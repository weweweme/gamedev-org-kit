import { readdirSync } from "node:fs";
import { expect, type Page, type Route, type WebSocketRoute } from "@playwright/test";
import { CLOUD_URL } from "../playwright.config";

type Role = "owner" | "editor" | "viewer";

interface Row {
  team_id: string;
  kind: string;
  slug: string;
  content: unknown;
  version: number;
  deleted: boolean;
  updated_at: string;
}

interface HistoryRow {
  id: number;
  team_id: string;
  kind: string;
  slug: string;
  version: number;
  content: unknown;
  deleted: boolean;
  changed_at: string;
  changed_by: string;
}

/** A Phoenix (Supabase Realtime) socket as the fake server sees it. */
interface Socket {
  ws: WebSocketRoute;
  /** topic → presence key and the team its postgres_changes filter names */
  joined: Map<string, { key: string; team: string | undefined }>;
}

interface FakeTeam {
  id: string;
  name: string;
  personal: boolean;
  /** user id → role */
  members: Map<string, Role>;
  docs: Map<string, Row>;
}

export const USERS = {
  alice: "00000000-0000-4000-8000-00000000a11c",
  bob: "00000000-0000-4000-8000-000000000b0b",
} as const;
export type UserName = keyof typeof USERS;

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
let counter = 0;
const newId = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

/** `team_id=eq.X` → X */
const eq = (url: URL, name: string) => url.searchParams.get(name)?.replace(/^eq\./, "");

/**
 * An in-memory account server shared by every page installed on it: GitHub sign-in, personal and
 * shared teams, invites, roles, and versioned documents. It follows the rules of the real
 * migrations closely enough for the app's flows (owners only, last owner, expired invites).
 */
export function fakeCloud() {
  const teams = new Map<string, FakeTeam>();
  const invites = new Map<string, { team: string; role: Role }>();
  const saves: string[] = [];
  const history: HistoryRow[] = [];
  const sockets = new Set<Socket>();
  /** topic → presence key → metas */
  const presence = new Map<string, Map<string, unknown[]>>();
  let down = false;
  let refs = 0;

  const send = (
    socket: Socket,
    topic: string,
    event: string,
    payload: unknown,
    ref?: string,
    joinRef?: string,
  ) => socket.ws.send(JSON.stringify([joinRef ?? null, ref ?? null, topic, event, payload]));
  const broadcast = (topic: string, event: string, payload: unknown) => {
    for (const socket of sockets) if (socket.joined.has(topic)) send(socket, topic, event, payload);
  };
  const presenceOf = (topic: string) => {
    const state = presence.get(topic) ?? new Map<string, unknown[]>();
    presence.set(topic, state);
    return state;
  };
  const presenceState = (topic: string) =>
    Object.fromEntries([...presenceOf(topic)].map(([key, metas]) => [key, { metas }]));

  const realtime = (ws: WebSocketRoute) => {
    const socket: Socket = { ws, joined: new Map() };
    sockets.add(socket);
    ws.onMessage((raw) => {
      const [joinRef, ref, topic, event, payload] = JSON.parse(String(raw)) as [
        string | null,
        string,
        string,
        string,
        Record<string, unknown>,
      ];
      const ok = (response: unknown = {}) =>
        send(socket, topic, "phx_reply", { status: "ok", response }, ref, joinRef ?? undefined);
      if (event === "phx_join") {
        const config = (payload.config ?? {}) as {
          postgres_changes?: { filter?: string }[];
          presence?: { key?: string };
        };
        const changes = config.postgres_changes ?? [];
        socket.joined.set(topic, {
          key: config.presence?.key || `anon-${++refs}`,
          team: changes[0]?.filter?.replace("team_id=eq.", ""),
        });
        ok({ postgres_changes: changes.map((change, i) => ({ ...change, id: i + 1 })) });
        send(
          socket,
          topic,
          "presence_state",
          presenceState(topic),
          undefined,
          joinRef ?? undefined,
        );
      } else if (event === "presence") {
        const join = socket.joined.get(topic);
        const body = payload as { event: string; payload?: unknown };
        if (join && body.event === "track") {
          const meta = { ...(body.payload as object), phx_ref: `ref${++refs}` };
          const before = presenceOf(topic).get(join.key);
          presenceOf(topic).set(join.key, [meta]);
          broadcast(topic, "presence_diff", {
            joins: { [join.key]: { metas: [meta] } },
            leaves: before ? { [join.key]: { metas: before } } : {},
          });
        }
        ok();
      } else if (event === "phx_leave") {
        leave(socket, topic);
        ok();
      } else {
        ok(); // heartbeat, access_token
      }
    });
    ws.onClose(() => {
      for (const topic of [...socket.joined.keys()]) leave(socket, topic);
      sockets.delete(socket);
    });
  };
  const leave = (socket: Socket, topic: string) => {
    const join = socket.joined.get(topic);
    socket.joined.delete(topic);
    const metas = join && presenceOf(topic).get(join.key);
    if (join && metas) {
      presenceOf(topic).delete(join.key);
      broadcast(topic, "presence_diff", { joins: {}, leaves: { [join.key]: { metas } } });
    }
  };
  /** Tells every socket watching `team` that a document changed (Postgres changes). */
  const notify = (team: string, row: unknown) => {
    for (const socket of sockets) {
      for (const [topic, join] of socket.joined) {
        if (join.team !== team) continue;
        send(socket, topic, "postgres_changes", {
          ids: [1],
          data: {
            schema: "public",
            table: "documents",
            commit_timestamp: new Date().toISOString(),
            type: "UPDATE",
            record: row,
            old_record: {},
            columns: [],
            errors: null,
          },
        });
      }
    }
  };
  /** Same folding rule as the record_document_history trigger. */
  const record = (row: Row, by: string) => {
    const latest = history.find(
      (h) => h.team_id === row.team_id && h.kind === row.kind && h.slug === row.slug,
    );
    if (
      latest &&
      latest.changed_by === by &&
      latest.deleted === row.deleted &&
      Date.parse(row.updated_at) - Date.parse(latest.changed_at) < 10 * 60_000
    ) {
      Object.assign(latest, {
        version: row.version,
        content: row.content,
        changed_at: row.updated_at,
      });
    } else {
      history.unshift({
        id: history.length + 1,
        team_id: row.team_id,
        kind: row.kind,
        slug: row.slug,
        version: row.version,
        content: row.content,
        deleted: row.deleted,
        changed_at: row.updated_at,
        changed_by: by,
      });
    }
  };

  /** The provider of each sign-in started (github, google). */
  const providers: string[] = [];

  const shareLinks = new Map<
    string,
    { team: string; kind: string; slug: string; costs: boolean; people: boolean; created: string }
  >();
  const COSTS = ["roleRates", "nodeRates", "contracts", "fixedCosts", "funding", "progress"];
  const withoutCosts = (plan: Record<string, unknown>) => {
    const out = Object.fromEntries(Object.entries(plan).filter(([key]) => !COSTS.includes(key)));
    const { spending: _s, ...kept } = (plan.progress ?? {}) as Record<string, unknown>;
    return Object.keys(kept).length ? { ...out, progress: kept } : out;
  };

  /** What the server check reads: sign-in providers on, and server_info. */
  const server = {
    providers: { github: true, google: true } as Record<string, boolean>,
    info: {
      migrations: readdirSync(new URL("../../cloud/supabase/migrations", import.meta.url))
        .map((name) => name.split("_")[0] as string)
        .sort() as string[] | null,
      pg_net: true,
      pg_cron: true,
      webhook_job: true,
      last_run: { status: "succeeded", at: "2027-01-04T00:05:00Z" } as {
        status: string;
        at: string;
      } | null,
    },
  };

  /** Plan digests the app uploaded, by team and plan id. */
  const digests = new Map<string, Map<string, unknown>>();
  type FakeWebhook = {
    id: string;
    team: string;
    kind: string;
    url: string;
    lang: string;
    time_zone: string;
    weekly: boolean;
    alerts: boolean;
    app_url: string;
    last_sent_at: string | null;
  };
  const webhooks = new Map<string, FakeWebhook>();
  /** Test sends: which webhook, with the team's digests at that moment. */
  const webhookTests: { webhook: string; digests: string[] }[] = [];
  type Node = { people?: unknown; children?: Node[] } & Record<string, unknown>;
  const withoutPeople = (org: { nodes?: Node[] }) => {
    const strip = (nodes: Node[]): Node[] =>
      nodes.map(({ people: _p, children, ...node }) =>
        children ? { ...node, children: strip(children) } : node,
      );
    return org.nodes ? { ...org, nodes: strip(org.nodes) } : org;
  };

  const addTeam = (name: string, owner: string, personal: boolean) => {
    const team: FakeTeam = {
      id: newId(),
      name,
      personal,
      members: new Map([[owner, "owner"]]),
      docs: new Map(),
    };
    teams.set(team.id, team);
    return team;
  };
  const personal = Object.fromEntries(
    Object.entries(USERS).map(([name, id]) => [name, addTeam("My workspace", id, true)]),
  ) as Record<UserName, FakeTeam>;

  const session = (who: UserName) => {
    const now = Math.floor(Date.now() / 1000);
    const id = USERS[who];
    return {
      access_token: `${b64({ alg: "HS256" })}.${b64({ sub: id, role: "authenticated", exp: now + 3600 })}.sig`,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: now + 3600,
      refresh_token: `refresh-${who}`,
      user: {
        id,
        aud: "authenticated",
        role: "authenticated",
        email: `${who}@example.com`,
        app_metadata: { provider: "github" },
        user_metadata: { user_name: who },
        created_at: new Date().toISOString(),
      },
    };
  };

  const fail = (route: Route, message: string, code = "P0001") =>
    route.fulfill({ status: 400, json: { code, message } });

  const install = async (page: Page, who: UserName = "alice") => {
    const me = USERS[who];
    const roleIn = (team: string) => teams.get(team)?.members.get(me);
    // Live updates and presence over a fake Supabase Realtime socket.
    await page.routeWebSocket(/\/realtime\/v1\//, realtime);
    await page.route(`${CLOUD_URL}/**`, async (route) => {
      const request = route.request();
      const method = request.method();
      const url = new URL(request.url());
      const path = url.pathname;
      const body = () => request.postDataJSON() as Record<string, unknown>;

      if (path === "/auth/v1/authorize") {
        providers.push(url.searchParams.get("provider") ?? "");
        // GitHub's sign-in page, approved at once: back to the app with a code.
        const back = new URL(url.searchParams.get("redirect_to") ?? "/");
        back.searchParams.set("code", "e2e-code");
        return route.fulfill({ status: 302, headers: { location: back.toString() } });
      }
      if (path === "/auth/v1/health") return route.fulfill({ json: { name: "GoTrue" } });
      if (path === "/auth/v1/settings")
        return route.fulfill({ json: { external: { email: true, ...server.providers } } });
      if (path === "/auth/v1/token") return route.fulfill({ json: session(who) });
      if (path === "/auth/v1/user") return route.fulfill({ json: session(who).user });
      if (path === "/auth/v1/logout") return route.fulfill({ status: 204 });
      if (down) return route.abort("connectionrefused");

      if (path === "/rest/v1/team_members" && method === "GET") {
        const rows = [...teams.values()]
          .filter((team) => team.members.has(me))
          .map((team) => ({
            role: team.members.get(me),
            team: { id: team.id, name: team.name, personal: team.personal },
          }));
        return route.fulfill({ json: rows });
      }
      if (path === "/rest/v1/team_members" && (method === "PATCH" || method === "DELETE")) {
        const team = teams.get(eq(url, "team_id") ?? "");
        const user = eq(url, "user_id") ?? "";
        if (!team || (roleIn(team.id) !== "owner" && user !== me))
          return fail(route, "forbidden", "42501");
        const next = new Map(team.members);
        if (method === "DELETE") next.delete(user);
        else next.set(user, body().role as Role);
        if (![...next.values()].includes("owner")) return fail(route, "last_owner");
        team.members = next;
        return route.fulfill({ status: 204 });
      }
      if (path === "/rest/v1/teams" && method === "PATCH") {
        const team = teams.get(eq(url, "id") ?? "");
        if (!team || roleIn(team.id) !== "owner") return fail(route, "forbidden", "42501");
        team.name = body().name as string;
        return route.fulfill({ status: 204 });
      }
      if (path === "/rest/v1/team_invites" && method === "POST") {
        const { team_id, role } = body() as { team_id: string; role: Role };
        if (roleIn(team_id) !== "owner") return fail(route, "forbidden", "42501");
        const code = `invite${invites.size + 1}`;
        invites.set(code, { team: team_id, role });
        return route.fulfill({ json: { code } });
      }
      if (path === "/rest/v1/rpc/create_team") {
        return route.fulfill({ json: addTeam(body().team_name as string, me, false).id });
      }
      if (path === "/rest/v1/rpc/accept_invite") {
        const invite = invites.get(body().invite_code as string);
        const team = invite && teams.get(invite.team);
        if (!invite || !team) return fail(route, "invalid_invite");
        if (!team.members.has(me)) team.members.set(me, invite.role);
        return route.fulfill({ json: team.id });
      }
      if (path === "/rest/v1/rpc/team_members_of") {
        const team = teams.get(body().team as string);
        if (!team || !roleIn(team.id)) return route.fulfill({ json: [] });
        const names = Object.fromEntries(Object.entries(USERS).map(([n, id]) => [id, n]));
        return route.fulfill({
          json: [...team.members].map(([user_id, role]) => ({
            user_id,
            role,
            display_name: names[user_id] ?? null,
          })),
        });
      }
      if (path === "/rest/v1/share_links") {
        if (method === "GET") {
          const team = eq(url, "team_id") ?? "";
          if (!roleIn(team)) return route.fulfill({ json: [] });
          return route.fulfill({
            json: [...shareLinks]
              .filter(([, link]) => link.team === team)
              .map(([token, link]) => ({
                token,
                kind: link.kind,
                slug: link.slug,
                include_costs: link.costs,
                include_people: link.people,
                created_at: link.created,
              })),
          });
        }
        if (method === "POST") {
          const b = body();
          const role = roleIn(b.team_id as string);
          if (!role || role === "viewer") return fail(route, "forbidden", "42501");
          const token = `${"ab".repeat(30)}${String(shareLinks.size).padStart(4, "0")}`;
          shareLinks.set(token, {
            team: b.team_id as string,
            kind: b.kind as string,
            slug: b.slug as string,
            costs: Boolean(b.include_costs),
            people: Boolean(b.include_people),
            created: new Date().toISOString(),
          });
          return route.fulfill({ json: { token } });
        }
        if (method === "DELETE") {
          const token = eq(url, "token") ?? "";
          const link = shareLinks.get(token);
          const role = link && roleIn(link.team);
          if (!role || role === "viewer") return fail(route, "forbidden", "42501");
          shareLinks.delete(token);
          return route.fulfill({ status: 204 });
        }
      }
      if (path === "/rest/v1/plan_digests") {
        const team = eq(url, "team_id") ?? "";
        if (method === "GET") {
          if (!roleIn(team)) return route.fulfill({ json: [] });
          return route.fulfill({
            json: [...(digests.get(team) ?? [])].map(([slug, digest]) => ({ slug, digest })),
          });
        }
        if (method === "POST") {
          const rows = request.postDataJSON() as {
            team_id: string;
            slug: string;
            digest: unknown;
          }[];
          for (const row of rows) {
            const role = roleIn(row.team_id);
            if (!role || role === "viewer") return fail(route, "forbidden", "42501");
            const mine = digests.get(row.team_id) ?? new Map();
            mine.set(row.slug, row.digest);
            digests.set(row.team_id, mine);
          }
          return route.fulfill({ status: 201 });
        }
        if (method === "DELETE") {
          const role = roleIn(team);
          if (!role || role === "viewer") return fail(route, "forbidden", "42501");
          const slugs = (url.searchParams.get("slug") ?? "").replace(/^in\.\(|\)$/g, "").split(",");
          for (const slug of slugs) digests.get(team)?.delete(slug.replace(/^"|"$/g, ""));
          return route.fulfill({ status: 204 });
        }
      }
      if (path === "/rest/v1/team_webhooks") {
        if (method === "GET") {
          const team = eq(url, "team_id") ?? "";
          if (roleIn(team) !== "owner") return route.fulfill({ json: [] });
          return route.fulfill({
            json: [...webhooks.values()].filter((hook) => hook.team === team),
          });
        }
        if (method === "POST") {
          const b = body();
          if (roleIn(b.team_id as string) !== "owner") return fail(route, "forbidden", "42501");
          const id = newId();
          webhooks.set(id, {
            id,
            team: b.team_id as string,
            kind: b.kind as string,
            url: b.url as string,
            lang: b.lang as string,
            time_zone: b.time_zone as string,
            weekly: true,
            alerts: true,
            app_url: b.app_url as string,
            last_sent_at: null,
          });
          return route.fulfill({ status: 201 });
        }
        const hook = webhooks.get(eq(url, "id") ?? "");
        if (!hook || roleIn(hook.team) !== "owner") return fail(route, "forbidden", "42501");
        if (method === "PATCH") Object.assign(hook, body());
        if (method === "DELETE") webhooks.delete(hook.id);
        return route.fulfill({ status: 204 });
      }
      if (path === "/rest/v1/rpc/send_test_webhook") {
        const hook = webhooks.get(body().webhook as string);
        if (!hook || roleIn(hook.team) !== "owner") return fail(route, "forbidden", "42501");
        webhookTests.push({
          webhook: hook.id,
          digests: [...(digests.get(hook.team)?.keys() ?? [])],
        });
        hook.last_sent_at = new Date().toISOString();
        return route.fulfill({ json: webhookTests.length });
      }
      if (path === "/rest/v1/rpc/server_info") return route.fulfill({ json: server.info });
      if (path === "/rest/v1/rpc/webhook_result") {
        return route.fulfill({ json: [{ status_code: 200, error: null }] });
      }
      if (path === "/rest/v1/rpc/shared_document") {
        // Anyone, signed in or not: the same trimming as the shared_document function.
        const link = shareLinks.get(body().share_token as string);
        const team = link && teams.get(link.team);
        const row = team?.docs.get(`${link?.kind}/${link?.slug}`);
        if (!link || !team || !row || row.deleted) return route.fulfill({ json: null });
        let doc = row.content as Record<string, unknown>;
        if (link.kind === "plan" && !link.costs) doc = withoutCosts(doc);
        if (link.kind === "org" && !link.people) doc = withoutPeople(doc);
        const shared: Record<string, unknown> = { kind: link.kind, updatedAt: row.updated_at, doc };
        if (link.kind === "plan") {
          const org = team.docs.get(`org/${String(doc.org)}`);
          if (org && !org.deleted)
            shared.org = link.people
              ? org.content
              : withoutPeople(org.content as { nodes?: Node[] });
          const process = team.docs.get(`process/${String(doc.process)}`);
          if (process && !process.deleted) shared.process = process.content;
        }
        return route.fulfill({ json: shared });
      }
      if (path === "/rest/v1/document_history") {
        const select = url.searchParams.get("select") ?? "";
        const id = eq(url, "id");
        if (id) {
          const row = history.find((h) => String(h.id) === id);
          if (!row || !roleIn(row.team_id))
            return route.fulfill({ status: 406, json: { message: "none" } });
          return route.fulfill({ json: { content: row.content } });
        }
        const team = eq(url, "team_id") ?? "";
        if (!roleIn(team) || !select) return route.fulfill({ json: [] });
        return route.fulfill({
          json: history
            .filter((h) => h.team_id === team)
            .map(({ content, ...rest }) => ({
              ...rest,
              name: (content as { name?: unknown } | null)?.name ?? null,
            })),
        });
      }
      if (path === "/rest/v1/documents") {
        const team = teams.get(eq(url, "team_id") ?? "");
        if (!team || !roleIn(team.id)) return route.fulfill({ json: [] });
        return route.fulfill({ json: [...team.docs.values()] });
      }
      if (path === "/rest/v1/rpc/save_document") {
        const b = body();
        const team = teams.get(b.team as string);
        const role = team && roleIn(team.id);
        if (!team || !role || role === "viewer") return fail(route, "forbidden", "42501");
        const key = `${b.doc_kind}/${b.doc_slug}`;
        const row = team.docs.get(key);
        if ((row?.version ?? null) !== b.expected_version) return fail(route, "conflict");
        const version = (row?.version ?? 0) + 1;
        const saved: Row = {
          team_id: team.id,
          kind: b.doc_kind as string,
          slug: b.doc_slug as string,
          content: b.doc_content,
          version,
          deleted: false,
          updated_at: new Date().toISOString(),
        };
        team.docs.set(key, saved);
        record(saved, me);
        notify(team.id, saved);
        saves.push(key);
        return route.fulfill({ json: version });
      }
      return route.fulfill({ status: 404, json: { message: `no ${method} ${path}` } });
    });
  };

  return {
    /** Alice's personal team's documents, by `kind/slug`. */
    docs: personal.alice.docs,
    personal,
    teams,
    saves,
    history,
    shareLinks,
    digests,
    server,
    webhooks,
    webhookTests,
    install,
    providers,
    teamNamed: (name: string) => [...teams.values()].find((team) => team.name === name),
    setDown: (value: boolean) => {
      down = value;
    },
  };
}

export async function draftPlan(page: Page) {
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByLabel("출시까지 (개월)").fill("12");
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByRole("button", { name: "초안 만들기" }).click();
}

/** The sync panel's account section; opens the panel if it is closed. */
export async function accountPanel(page: Page) {
  const account = page.getByRole("region", { name: "계정으로 동기화" });
  if (!(await account.isVisible())) await page.getByRole("button", { name: "동기화" }).click();
  return account;
}

export async function signIn(page: Page) {
  const account = await accountPanel(page);
  await account.getByRole("button", { name: "GitHub로 로그인" }).click();
  // The sign-in round trip reloads the app with a code, which the app exchanges and drops.
  await page.waitForURL(/[?&]code=/);
  await expect(page).not.toHaveURL(/code=/);
  await accountPanel(page);
  await expect(account.getByRole("status")).toContainText("마지막 동기화");
  return account;
}
