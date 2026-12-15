import { expect, type Page, type Route } from "@playwright/test";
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
  let down = false;

  /** The provider of each sign-in started (github, google). */
  const providers: string[] = [];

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
    // Live updates: accept the socket and stay quiet.
    await page.routeWebSocket(/\/realtime\/v1\//, () => {});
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
        team.docs.set(key, {
          team_id: team.id,
          kind: b.doc_kind as string,
          slug: b.doc_slug as string,
          content: b.doc_content,
          version,
          deleted: false,
          updated_at: new Date().toISOString(),
        });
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
