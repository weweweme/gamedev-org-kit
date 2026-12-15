import type { SyncKey, SyncState } from "@gamedev-org-kit/core";
import type { RealtimeChannel, SupabaseClient, User } from "@supabase/supabase-js";
import { create } from "zustand";
import { flushDrafts } from "../drafts";
import { onLocalChange, type SyncSummary, syncWith } from "../sync/engine";
import { cloudClient } from "./client";
import { cloudConfigured } from "./config";
import { CloudError, type CloudErrorKind, cloudError, teamRemote } from "./remote";

/**
 * Signing in to the account server and keeping this browser's documents in step with the
 * user's team there. Local first: documents are always saved in this browser, and the server is
 * brought up to date in the background. When the server cannot be reached (offline, or a free
 * project that is paused), work goes on here and is merged the next time it can be reached.
 */

const STORAGE = "gamedev-org-kit:cloud";
const AUTO_DELAY = 4_000;
const LIVE_DELAY = 1_000;
const FOCUS_INTERVAL = 60_000;

export interface CloudUser {
  id: string;
  name: string;
  avatar: string | undefined;
}

interface Saved {
  /** Whose state this is; reset when someone else signs in on this browser. */
  userId: string | undefined;
  teamId: string | undefined;
  base: SyncState;
  updated: Record<SyncKey, number>;
  lastSync: number | undefined;
}

interface CloudState extends Saved {
  user: CloudUser | undefined;
  status: "off" | "signed-out" | "idle" | "syncing" | "error";
  error: Exclude<CloudErrorKind, "conflict"> | undefined;
  summary: SyncSummary | undefined;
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

export const useCloud = create<CloudState>()(() => ({
  ...load(),
  user: undefined,
  status: "off",
  error: undefined,
  summary: undefined,
}));
useCloud.subscribe(({ userId, teamId, base, updated, lastSync }) => {
  try {
    localStorage.setItem(STORAGE, JSON.stringify({ userId, teamId, base, updated, lastSync }));
  } catch {
    // Storage can be off (private mode); sync then starts over on the next visit.
  }
});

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

async function personalTeam(c: SupabaseClient, userId: string): Promise<string> {
  const { data, error, status } = await c
    .from("teams")
    .select("id")
    .eq("personal", true)
    .eq("created_by", userId)
    .limit(1);
  if (error) throw cloudError(error, status);
  const id = (data as { id: string }[] | null)?.[0]?.id;
  if (!id) throw new CloudError("other", "no personal team");
  return id;
}

function listen(c: SupabaseClient, team: string) {
  if (channel) void c.removeChannel(channel);
  // Someone (or this user on another device) saved a document of this team: catch up soon.
  channel = c
    .channel(`documents:${team}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "documents", filter: `team_id=eq.${team}` },
      () => schedule(LIVE_DELAY),
    )
    .subscribe();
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
  if (fresh || !state.user) void runCloudSync();
}

function signedOut() {
  clearTimeout(timer);
  if (channel && client) void client.removeChannel(channel);
  channel = undefined;
  useCloud.setState({
    user: undefined,
    status: "signed-out",
    error: undefined,
    summary: undefined,
  });
}

/** Starts accounts if the build has an account server; restores a session from an earlier visit. */
export async function startCloud(): Promise<void> {
  if (!cloudConfigured) return;
  useCloud.setState({ status: "signed-out" });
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

  const c = await cloudClient();
  client = c;
  c.auth.onAuthStateChange((_event, session) => {
    // Calls back into the client must wait until this callback has returned.
    setTimeout(() => (session?.user ? signedIn(session.user) : signedOut()), 0);
  });
  // Back from the sign-in page: the code in the address has been exchanged; drop it.
  const url = new URL(window.location.href);
  if (url.searchParams.has("code")) {
    await c.auth.getSession();
    url.searchParams.delete("code");
    window.history.replaceState(window.history.state, "", url);
  }
}

/** Leaves for GitHub's sign-in page and comes back here signed in. */
export async function signIn(): Promise<void> {
  const c = client ?? (await cloudClient());
  // The sign-in page reloads the app; keep the last edit.
  await flushDrafts();
  const back = new URL(window.location.href);
  back.hash = "";
  back.search = "";
  await c.auth.signInWithOAuth({ provider: "github", options: { redirectTo: back.toString() } });
}

/** Signs out here. Documents stay in this browser and on the server. */
export async function signOut(): Promise<void> {
  signedOut();
  await client?.auth.signOut();
}

/** One full sync with the user's team on the server. */
export async function runCloudSync(): Promise<void> {
  const state = useCloud.getState();
  const c = client;
  if (!c || !state.user || state.status === "syncing") return;
  useCloud.setState({ status: "syncing", error: undefined });
  try {
    const team = state.teamId ?? (await personalTeam(c, state.user.id));
    if (!channel) listen(c, team);
    let result: Awaited<ReturnType<typeof syncWith>> | undefined;
    // A conflict means someone saved in between: read again and merge once more.
    for (let attempt = 0; !result; attempt++) {
      try {
        const now = useCloud.getState();
        result = await syncWith(teamRemote(c, team), now.base, now.updated);
      } catch (e) {
        if (!(e instanceof CloudError && e.kind === "conflict") || attempt >= 2) throw e;
      }
    }
    if (!useCloud.getState().user) return;
    useCloud.setState({ teamId: team, ...result, lastSync: Date.now(), status: "idle" });
  } catch (e) {
    const kind = e instanceof CloudError ? e.kind : "other";
    useCloud.setState({
      status: "error",
      error: kind === "conflict" ? "other" : kind,
    });
  }
}
