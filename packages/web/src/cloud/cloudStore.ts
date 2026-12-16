import type { SyncKey, SyncKind, SyncState } from "@gamedev-org-kit/core";
import type { RealtimeChannel, SupabaseClient, User } from "@supabase/supabase-js";
import { create } from "zustand";
import { flushDrafts } from "../drafts";
import { usePlans } from "../planStore";
import { type Tab, useView } from "../store";
import { onLocalChange, putAsEdit, type SyncSummary, syncWith, validDoc } from "../sync/engine";
import { activeTeam, dropWorkspace, perWorkspace, switchWorkspace } from "../workspace";
import { cloudClient } from "./client";
import { type AuthProvider, cloudConfigured } from "./config";
import { syncDigests } from "./digests";
import { CloudError, type CloudErrorKind, cloudError, teamRemote } from "./remote";

/**
 * Signing in to the account server and keeping this browser's documents in step with a team
 * there: the user's personal team in their own workspace, or the open team's. Local first:
 * documents are always saved in this browser, and the server is brought up to date in the
 * background. When the server cannot be reached (offline, or a free project that is paused), work
 * goes on here and is merged the next time it can be reached.
 */

const STORAGE = perWorkspace("gamedev-org-kit:cloud");
const INVITE = "gamedev-org-kit:invite";
const AUTO_DELAY = 4_000;
const LIVE_DELAY = 1_000;
const FOCUS_INTERVAL = 60_000;

export type Role = "owner" | "editor" | "viewer";

export interface CloudUser {
  id: string;
  name: string;
  avatar: string | undefined;
}

export interface Team {
  id: string;
  name: string;
  personal: boolean;
  role: Role;
}

/** Someone else with the same team open right now, and which tab they are on. */
export interface Viewer {
  id: string;
  name: string;
  tab: Tab;
}

export interface Member {
  userId: string;
  role: Role;
  name: string | null;
}

interface Saved {
  /** Whose state this is; reset when someone else signs in on this browser. */
  userId: string | undefined;
  teamId: string | undefined;
  base: SyncState;
  updated: Record<SyncKey, number>;
  lastSync: number | undefined;
}

export interface CloudState extends Saved {
  user: CloudUser | undefined;
  status: "off" | "signed-out" | "idle" | "syncing" | "error";
  error: Exclude<CloudErrorKind, "conflict"> | undefined;
  summary: SyncSummary | undefined;
  /** The teams the user belongs to, the personal one first. */
  teams: Team[];
  /** An invite code from the address, waiting for sign-in. */
  pendingInvite: string | undefined;
  inviteError: boolean;
  /** Others who have this workspace's team open (not this user, on any device). */
  viewers: Viewer[];
}

const empty: Saved = {
  userId: undefined,
  teamId: undefined,
  base: {},
  updated: {},
  lastSync: undefined,
};

function load(): Saved {
  try {
    const raw = localStorage.getItem(STORAGE);
    return raw ? { ...empty, ...(JSON.parse(raw) as Partial<Saved>) } : empty;
  } catch {
    return empty;
  }
}

function loadInvite(): string | undefined {
  try {
    return localStorage.getItem(INVITE) ?? undefined;
  } catch {
    return undefined;
  }
}

function saveInvite(code: string | undefined) {
  try {
    if (code) localStorage.setItem(INVITE, code);
    else localStorage.removeItem(INVITE);
  } catch {
    // Without storage the invite lasts for this page only.
  }
}

export const useCloud = create<CloudState>()(() => ({
  ...load(),
  user: undefined,
  status: "off",
  error: undefined,
  summary: undefined,
  teams: [],
  pendingInvite: loadInvite(),
  inviteError: false,
  viewers: [],
}));
useCloud.subscribe(({ userId, teamId, base, updated, lastSync }) => {
  try {
    localStorage.setItem(STORAGE, JSON.stringify({ userId, teamId, base, updated, lastSync }));
  } catch {
    // Storage can be off (private mode); sync then starts over on the next visit.
  }
});

/** The team whose documents this workspace shows, once the teams are known. */
export function currentTeam(state: Pick<CloudState, "teams"> = useCloud.getState()) {
  return activeTeam
    ? state.teams.find((team) => team.id === activeTeam)
    : state.teams.find((team) => team.personal);
}

const toUser = (user: User): CloudUser => {
  const meta = user.user_metadata as Record<string, string | undefined>;
  return {
    id: user.id,
    name: meta.user_name ?? meta.preferred_username ?? meta.name ?? user.email ?? "",
    avatar: meta.avatar_url,
  };
};

let client: SupabaseClient | undefined;
let channel: RealtimeChannel | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

function schedule(delay: number) {
  if (!useCloud.getState().user) return;
  clearTimeout(timer);
  timer = setTimeout(() => void runCloudSync(), delay);
}

function api(): SupabaseClient {
  if (!client) throw new CloudError("other", "not started");
  return client;
}

async function loadTeams(c: SupabaseClient, userId: string): Promise<Team[]> {
  const { data, error, status } = await c
    .from("team_members")
    .select("role, team:teams(id, name, personal)")
    .eq("user_id", userId);
  if (error) throw cloudError(error, status);
  const rows = (data ?? []) as unknown as {
    role: Role;
    team: { id: string; name: string; personal: boolean } | null;
  }[];
  return rows
    .filter((row) => row.team)
    .map((row) => ({ ...(row.team as NonNullable<typeof row.team>), role: row.role }))
    .sort((a, b) => Number(b.personal) - Number(a.personal) || a.name.localeCompare(b.name));
}

let stopTabTracking: (() => void) | undefined;

function listen(c: SupabaseClient, team: string, user: CloudUser) {
  if (channel) void c.removeChannel(channel);
  stopTabTracking?.();
  const live = c.channel(`documents:${team}`, { config: { presence: { key: user.id } } });
  const announce = () =>
    void live.track({ name: user.name, tab: useView.getState().tab }).catch(() => {});
  channel = live
    // Someone (or this user on another device) saved a document of this team: catch up soon.
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "documents", filter: `team_id=eq.${team}` },
      () => schedule(LIVE_DELAY),
    )
    // Who else has the team open.
    .on("presence", { event: "sync" }, () => {
      const state = live.presenceState<{ name: string; tab: Tab }>();
      const viewers = Object.entries(state)
        .filter(([id]) => id !== user.id)
        .map(([id, metas]) => {
          const last = metas[metas.length - 1];
          return { id, name: last?.name ?? "", tab: last?.tab ?? "org" };
        });
      useCloud.setState({ viewers });
    })
    .subscribe((status) => {
      if (status === "SUBSCRIBED") announce();
    });
  stopTabTracking = useView.subscribe((state, prev) => {
    if (state.tab !== prev.tab) announce();
  });
}

function signedIn(user: User) {
  const state = useCloud.getState();
  const fresh = state.userId !== user.id;
  useCloud.setState({
    ...(fresh ? { ...empty, userId: user.id } : {}),
    user: toUser(user),
    status: "idle",
    error: undefined,
  });
  if (useCloud.getState().pendingInvite) void acceptPendingInvite();
  else if (fresh || !state.user) void runCloudSync();
}

function signedOut() {
  clearTimeout(timer);
  if (channel && client) void client.removeChannel(channel);
  channel = undefined;
  stopTabTracking?.();
  stopTabTracking = undefined;
  useCloud.setState({
    user: undefined,
    status: "signed-out",
    error: undefined,
    summary: undefined,
    teams: [],
    viewers: [],
  });
}

/** Starts accounts if the build has an account server; restores a session from an earlier visit. */
export async function startCloud(): Promise<void> {
  if (!cloudConfigured) return;
  useCloud.setState({ status: "signed-out" });

  // An invite link (?invite=…): keep the code until the user is signed in.
  const url = new URL(window.location.href);
  const invite = url.searchParams.get("invite");
  if (invite) {
    saveInvite(invite);
    useCloud.setState({ pendingInvite: invite, inviteError: false });
    url.searchParams.delete("invite");
    window.history.replaceState(window.history.state, "", url);
  }

  onLocalChange((keys) => {
    if (!useCloud.getState().user) return;
    const now = Date.now();
    const updated = { ...useCloud.getState().updated };
    for (const key of keys) updated[key] = now;
    useCloud.setState({ updated });
    schedule(AUTO_DELAY);
  });
  window.addEventListener("focus", () => {
    const { user, lastSync } = useCloud.getState();
    if (user && (!lastSync || Date.now() - lastSync > FOCUS_INTERVAL)) void runCloudSync();
  });
  window.addEventListener("online", () => schedule(0));
  // Leaving the page: leave the team's channel so others stop seeing this user at once.
  window.addEventListener("pagehide", () => {
    if (channel && client) void client.removeChannel(channel);
    channel = undefined;
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) schedule(0); // back from the cache: rejoin and catch up
  });

  const c = await cloudClient();
  client = c;
  c.auth.onAuthStateChange((_event, session) => {
    // Calls back into the client must wait until this callback has returned.
    setTimeout(() => (session?.user ? signedIn(session.user) : signedOut()), 0);
  });
  // Back from the sign-in page: the code in the address has been exchanged; drop it.
  if (url.searchParams.has("code")) {
    await c.auth.getSession();
    url.searchParams.delete("code");
    window.history.replaceState(window.history.state, "", url);
  }
}

/** Leaves for the provider's sign-in page (GitHub or Google) and comes back here signed in. */
export async function signIn(provider: AuthProvider = "github"): Promise<void> {
  const c = client ?? (await cloudClient());
  // The sign-in page reloads the app; keep the last edit.
  await flushDrafts();
  const back = new URL(window.location.href);
  back.hash = "";
  back.search = "";
  await c.auth.signInWithOAuth({ provider, options: { redirectTo: back.toString() } });
}

/** Signs out here. Documents stay in this browser and on the server; a team's copy is dropped. */
export async function signOut(): Promise<void> {
  signedOut();
  await client?.auth.signOut();
  if (activeTeam) {
    dropWorkspace(activeTeam);
    await switchWorkspace(undefined);
  }
}

/** One full sync with the current team on the server. */
export async function runCloudSync(): Promise<void> {
  const state = useCloud.getState();
  const c = client;
  if (!c || !state.user || state.status === "syncing") return;
  useCloud.setState({ status: "syncing", error: undefined });
  try {
    const teams = await loadTeams(c, state.user.id);
    useCloud.setState({ teams });
    const team = currentTeam({ teams });
    if (!team) {
      // Removed from the team (or it was deleted): back to the user's own workspace.
      if (activeTeam) {
        dropWorkspace(activeTeam);
        await switchWorkspace(undefined);
        return;
      }
      throw new CloudError("other", "no personal team");
    }
    if (!channel) listen(c, team.id, state.user);
    let result: Awaited<ReturnType<typeof syncWith>> | undefined;
    // A conflict means someone saved in between: read again and merge once more.
    for (let attempt = 0; !result; attempt++) {
      try {
        const now = useCloud.getState();
        result = await syncWith(teamRemote(c, team.id), now.base, now.updated, {
          readOnly: team.role === "viewer",
        });
      } catch (e) {
        if (!(e instanceof CloudError && e.kind === "conflict") || attempt >= 2) throw e;
      }
    }
    if (!useCloud.getState().user) return;
    useCloud.setState({ teamId: team.id, ...result, lastSync: Date.now(), status: "idle" });
    // Slack and Discord summaries are written from these; a failure here waits for the next sync.
    if (team.role !== "viewer") await syncDigests(c, team.id).catch(() => undefined);
  } catch (e) {
    const kind = e instanceof CloudError ? e.kind : "other";
    useCloud.setState({ status: "error", error: kind === "conflict" ? "other" : kind });
  }
}

// --- teams ---

/** Opens a team's workspace (undefined = the user's own). */
export function openWorkspace(team: string | undefined): Promise<void> {
  return switchWorkspace(team, flushDrafts);
}

async function acceptPendingInvite() {
  const { pendingInvite, user } = useCloud.getState();
  if (!pendingInvite || !user) return;
  const { data, error } = await api().rpc("accept_invite", {
    invite_code: pendingInvite,
    name: user.name || null,
  });
  saveInvite(undefined);
  useCloud.setState({ pendingInvite: undefined });
  if (error || !data) {
    useCloud.setState({ inviteError: true });
    void runCloudSync();
    return;
  }
  await openWorkspace(data as string);
}

export function dismissInviteError(): void {
  useCloud.setState({ inviteError: false });
}

/** Creates a team (the user is its owner) and opens it. */
export async function createTeam(name: string): Promise<void> {
  const { data, error, status } = await api().rpc("create_team", { team_name: name });
  if (error) throw cloudError(error, status);
  await openWorkspace(data as string);
}

export async function renameTeam(team: string, name: string): Promise<void> {
  const { error, status } = await api().from("teams").update({ name }).eq("id", team);
  if (error) throw cloudError(error, status);
  useCloud.setState({
    teams: useCloud.getState().teams.map((t) => (t.id === team ? { ...t, name } : t)),
  });
}

/** A link that lets whoever opens it join `team` with `role`, for 7 days and up to 10 people. */
export async function createInviteLink(team: string, role: Exclude<Role, "owner">) {
  const user = useCloud.getState().user;
  if (!user) throw new CloudError("forbidden", "signed out");
  const { data, error, status } = await api()
    .from("team_invites")
    .insert({ team_id: team, role, created_by: user.id })
    .select("code")
    .single();
  if (error) throw cloudError(error, status);
  const link = new URL(window.location.href);
  link.hash = "";
  link.search = "";
  link.searchParams.set("invite", (data as { code: string }).code);
  return link.toString();
}

export async function loadMembers(team: string): Promise<Member[]> {
  const { data, error, status } = await api().rpc("team_members_of", { team });
  if (error) throw cloudError(error, status);
  return ((data ?? []) as { user_id: string; role: Role; display_name: string | null }[]).map(
    (row) => ({ userId: row.user_id, role: row.role, name: row.display_name }),
  );
}

/** Thrown when a change would leave a team without an owner. */
export const LAST_OWNER = "last_owner";

function memberError(error: { message: string; code?: string }, status: number): Error {
  return error.message.includes(LAST_OWNER) ? new Error(LAST_OWNER) : cloudError(error, status);
}

export async function setMemberRole(team: string, userId: string, role: Role): Promise<void> {
  const { error, status } = await api()
    .from("team_members")
    .update({ role })
    .eq("team_id", team)
    .eq("user_id", userId);
  if (error) throw memberError(error, status);
}

export async function removeMember(team: string, userId: string): Promise<void> {
  const { error, status } = await api()
    .from("team_members")
    .delete()
    .eq("team_id", team)
    .eq("user_id", userId);
  if (error) throw memberError(error, status);
}

/** Leaves the open team and returns to the user's own workspace. */
export async function leaveTeam(team: string): Promise<void> {
  const user = useCloud.getState().user;
  if (!user) return;
  await removeMember(team, user.id);
  dropWorkspace(team);
  await switchWorkspace(undefined);
}

// --- history ---

export interface HistoryEntry {
  id: number;
  kind: SyncKind;
  slug: string;
  version: number;
  deleted: boolean;
  changedAt: string;
  changedBy: string | null;
  /** The document's name at that version (by language). */
  name: Record<string, string> | null;
}

/** The team's newest changes, newest first (several saves in a row by one person are one entry). */
export async function loadHistory(team: string): Promise<HistoryEntry[]> {
  const { data, error, status } = await api()
    .from("document_history")
    .select("id, kind, slug, version, deleted, changed_at, changed_by, name:content->name")
    .eq("team_id", team)
    .order("changed_at", { ascending: false })
    .limit(100);
  if (error) throw cloudError(error, status);
  return (
    (data ?? []) as unknown as {
      id: number;
      kind: SyncKind;
      slug: string;
      version: number;
      deleted: boolean;
      changed_at: string;
      changed_by: string | null;
      name: Record<string, string> | null;
    }[]
  ).map((row) => ({
    id: row.id,
    kind: row.kind,
    slug: row.slug,
    version: row.version,
    deleted: row.deleted,
    changedAt: row.changed_at,
    changedBy: row.changed_by,
    name: row.name,
  }));
}

/** Brings back a version: it replaces the document here and is saved like any edit. */
export async function restoreVersion(entry: HistoryEntry): Promise<void> {
  const { data, error, status } = await api()
    .from("document_history")
    .select("content")
    .eq("id", entry.id)
    .single();
  if (error) throw cloudError(error, status);
  const content = (data as { content: unknown }).content;
  if (!validDoc(entry.kind, content)) throw new CloudError("other", "invalid document");
  putAsEdit(entry.kind, { ...content, id: entry.slug }, { replace: true });
  openDocument(entry.kind, entry.slug);
}

/** Shows a document in its tab. */
export function openDocument(kind: SyncKind, id: string): void {
  const view = useView.getState();
  if (kind === "plan") {
    usePlans.getState().open(id);
    view.setTab("plan");
  } else if (kind === "process") {
    view.setProcess(id);
    view.setTab("process");
  } else {
    view.setOrg(id);
    view.setTab("org");
  }
}

// --- live share links ---

export interface ShareLink {
  token: string;
  kind: SyncKind;
  slug: string;
  includeCosts: boolean;
  includePeople: boolean;
  createdAt: string;
}

/** The address that opens a live share link. */
export function shareLinkUrl(token: string): string {
  const url = new URL(window.location.href);
  url.hash = "";
  url.search = "";
  url.searchParams.set("live", token);
  return url.toString();
}

export async function listShareLinks(team: string): Promise<ShareLink[]> {
  const { data, error, status } = await api()
    .from("share_links")
    .select("token, kind, slug, include_costs, include_people, created_at")
    .eq("team_id", team)
    .order("created_at", { ascending: false });
  if (error) throw cloudError(error, status);
  return (
    (data ?? []) as {
      token: string;
      kind: SyncKind;
      slug: string;
      include_costs: boolean;
      include_people: boolean;
      created_at: string;
    }[]
  ).map((row) => ({
    token: row.token,
    kind: row.kind,
    slug: row.slug,
    includeCosts: row.include_costs,
    includePeople: row.include_people,
    createdAt: row.created_at,
  }));
}

/** A link anyone can open to see the document as the team last saved it. */
export async function createShareLink(
  team: string,
  kind: SyncKind,
  slug: string,
  options: { includeCosts: boolean; includePeople: boolean },
): Promise<string> {
  const user = useCloud.getState().user;
  if (!user) throw new CloudError("forbidden", "signed out");
  const { data, error, status } = await api()
    .from("share_links")
    .insert({
      team_id: team,
      kind,
      slug,
      include_costs: options.includeCosts,
      include_people: options.includePeople,
      created_by: user.id,
    })
    .select("token")
    .single();
  if (error) throw cloudError(error, status);
  return (data as { token: string }).token;
}

/** Ends a link at once: whoever has it sees nothing from then on. */
export async function removeShareLink(token: string): Promise<void> {
  const { error, status } = await api().from("share_links").delete().eq("token", token);
  if (error) throw cloudError(error, status);
}

// --- Slack and Discord ---

export type WebhookKind = "slack" | "discord";

export interface Webhook {
  id: string;
  kind: WebhookKind;
  url: string;
  lang: "ko" | "en";
  timeZone: string;
  weekly: boolean;
  alerts: boolean;
  lastSentAt: string | undefined;
}

/** Which service a webhook address belongs to, or undefined when it is neither. */
export function webhookKind(url: string): WebhookKind | undefined {
  if (/^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]+$/.test(url)) return "slack";
  if (/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/[0-9]+\/[A-Za-z0-9_-]+$/.test(url))
    return "discord";
  return undefined;
}

/** The address with its secret part hidden, for showing in a list. */
export function maskWebhook(url: string): string {
  const cut = url.lastIndexOf("/");
  return `${url.slice(0, cut + 1)}${"•".repeat(6)}${url.slice(-4)}`;
}

/** The app's own address, for the "open" link at the end of each message. */
export function appUrl(): string {
  const url = new URL(window.location.href);
  url.hash = "";
  url.search = "";
  return url.toString();
}

export async function listWebhooks(team: string): Promise<Webhook[]> {
  const { data, error, status } = await api()
    .from("team_webhooks")
    .select("id, kind, url, lang, time_zone, weekly, alerts, last_sent_at")
    .eq("team_id", team)
    .order("created_at");
  if (error) throw cloudError(error, status);
  return (
    (data ?? []) as {
      id: string;
      kind: WebhookKind;
      url: string;
      lang: "ko" | "en";
      time_zone: string;
      weekly: boolean;
      alerts: boolean;
      last_sent_at: string | null;
    }[]
  ).map((row) => ({
    id: row.id,
    kind: row.kind,
    url: row.url,
    lang: row.lang,
    timeZone: row.time_zone,
    weekly: row.weekly,
    alerts: row.alerts,
    lastSentAt: row.last_sent_at ?? undefined,
  }));
}

export async function addWebhook(team: string, url: string, lang: "ko" | "en"): Promise<void> {
  const user = useCloud.getState().user;
  const kind = webhookKind(url);
  if (!user || !kind) throw new CloudError("forbidden", "bad webhook");
  let timeZone = "Asia/Seoul";
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || timeZone;
  } catch {
    // Seoul, then.
  }
  const { error, status } = await api().from("team_webhooks").insert({
    team_id: team,
    kind,
    url,
    lang,
    time_zone: timeZone,
    app_url: appUrl(),
    created_by: user.id,
  });
  if (error) throw cloudError(error, status);
  // The summary needs this team's digests; make sure they are there.
  await syncDigests(api(), team).catch(() => undefined);
}

export async function updateWebhook(
  id: string,
  change: Partial<Pick<Webhook, "weekly" | "alerts" | "lang">>,
): Promise<void> {
  const { error, status } = await api().from("team_webhooks").update(change).eq("id", id);
  if (error) throw cloudError(error, status);
}

export async function removeWebhook(id: string): Promise<void> {
  const { error, status } = await api().from("team_webhooks").delete().eq("id", id);
  if (error) throw cloudError(error, status);
}

/** Sends this week's summary now. Resolves with how it went, once the service has answered. */
export async function testWebhook(team: string, id: string): Promise<"ok" | "failed" | "waiting"> {
  await syncDigests(api(), team).catch(() => undefined);
  const sent = await api().rpc("send_test_webhook", { webhook: id });
  if (sent.error) throw cloudError(sent.error, sent.status);
  // pg_net posts in the background; ask for the answer a few times.
  for (let i = 0; i < 6; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    const { data, error, status } = await api().rpc("webhook_result", { webhook: id });
    if (error) throw cloudError(error, status);
    const row = (data as { status_code: number | null; error: string | null }[] | null)?.[0];
    if (row) return row.status_code && row.status_code < 300 ? "ok" : "failed";
  }
  return "waiting";
}
