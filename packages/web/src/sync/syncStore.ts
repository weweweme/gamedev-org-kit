import {
  contentHash,
  type SyncKey,
  type SyncKind,
  type SyncState,
  splitSyncKey,
  syncKey,
} from "@gamedev-org-kit/core";
import { create } from "zustand";
import { type Doc, onLocalChange, type Remote, type SyncSummary, syncWith } from "./engine";
import { findOrCreateGist, GistError, MANIFEST_FILE, readGist, writeGist } from "./gist";

export type { SyncSummary } from "./engine";

/**
 * Keeps the user's charts, processes, and plans in step with a private GitHub Gist, so the same
 * work shows up on every device. The merge itself is core's planSync; this file moves documents.
 */

const STORAGE = "gamedev-org-kit:sync";
const AUTO_DELAY = 8_000;
const FOCUS_INTERVAL = 60_000;

interface Saved {
  token: string;
  gistId: string | undefined;
  gistUrl: string | undefined;
  /** What both sides held after the last sync. */
  base: SyncState;
  /** When each local document last changed. */
  updated: Record<SyncKey, number>;
  lastSync: number | undefined;
}

interface SyncStoreState extends Saved {
  status: "off" | "idle" | "syncing" | "error";
  error: GistError["kind"] | undefined;
  summary: SyncSummary | undefined;
}

function load(): Saved {
  const empty: Saved = {
    token: "",
    gistId: undefined,
    gistUrl: undefined,
    base: {},
    updated: {},
    lastSync: undefined,
  };
  try {
    const raw = localStorage.getItem(STORAGE);
    return raw ? { ...empty, ...(JSON.parse(raw) as Partial<Saved>) } : empty;
  } catch {
    return empty;
  }
}

function persist(state: Saved) {
  const { token, gistId, gistUrl, base, updated, lastSync } = state;
  try {
    localStorage.setItem(
      STORAGE,
      JSON.stringify({ token, gistId, gistUrl, base, updated, lastSync }),
    );
  } catch {
    // Storage can be off (private mode); sync then lasts only for this page.
  }
}

const initial = load();
export const useSync = create<SyncStoreState>()(() => ({
  ...initial,
  status: initial.token ? "idle" : "off",
  error: undefined,
  summary: undefined,
}));
useSync.subscribe((state) => persist(state));

let timer: ReturnType<typeof setTimeout> | undefined;
function scheduleSync() {
  if (!useSync.getState().token) return;
  clearTimeout(timer);
  timer = setTimeout(() => void runSync(), AUTO_DELAY);
}

/** Notes when each document changes here, and syncs a little after the user stops editing. */
export function startSyncTracking(): void {
  onLocalChange((keys) => {
    const now = Date.now();
    const updated = { ...useSync.getState().updated };
    for (const key of keys) updated[key] = now;
    useSync.setState({ updated });
    scheduleSync();
  });
  window.addEventListener("focus", () => {
    const { token, lastSync } = useSync.getState();
    if (token && (!lastSync || Date.now() - lastSync > FOCUS_INTERVAL)) void runSync();
  });
  if (useSync.getState().token) void runSync();
}

export function connect(token: string): Promise<void> {
  useSync.setState({ token, status: "idle", error: undefined, gistId: undefined, base: {} });
  return runSync();
}

/** Forgets the token and the gist here. Documents stay in this browser and in the gist. */
export function disconnect(): void {
  clearTimeout(timer);
  useSync.setState({
    token: "",
    gistId: undefined,
    gistUrl: undefined,
    base: {},
    status: "off",
    error: undefined,
    summary: undefined,
  });
}

const fileOf = (key: SyncKey) => {
  const { kind, id } = splitSyncKey(key);
  return `${kind}--${encodeURIComponent(id)}.json`;
};
const keyOf = (file: string): SyncKey | undefined => {
  const match = /^(org|process|plan)--(.+)\.json$/.exec(file);
  return match ? syncKey(match[1] as SyncKind, decodeURIComponent(match[2] ?? "")) : undefined;
};

function gistRemote(token: string, gistId: string, fetcher?: typeof fetch): Remote {
  return {
    async read() {
      const files = await readGist(token, gistId, fetcher);
      let state: SyncState = {};
      try {
        state = (JSON.parse(files[MANIFEST_FILE] ?? "{}") as { docs?: SyncState }).docs ?? {};
      } catch {
        state = {};
      }
      const docs = new Map<SyncKey, unknown>();
      for (const [file, text] of Object.entries(files)) {
        const key = keyOf(file);
        if (!key) continue;
        try {
          const doc = JSON.parse(text);
          docs.set(key, doc);
          // A file the manifest does not list (edited by hand): take it as is.
          if (!state[key]) state[key] = { hash: contentHash(doc), updatedAt: 0 };
        } catch {
          // Unreadable file: leave it alone.
        }
      }
      return { state, docs };
    },
    async write(puts: Map<SyncKey, Doc>, deletes: SyncKey[], next: SyncState) {
      const changes: Record<string, string | null> = {};
      for (const [key, doc] of puts) changes[fileOf(key)] = JSON.stringify(doc, null, 2);
      for (const key of deletes) changes[fileOf(key)] = null;
      changes[MANIFEST_FILE] = JSON.stringify({ version: 1, docs: next }, null, 2);
      await writeGist(token, gistId, changes, fetcher);
    },
  };
}

/** One full sync: read the gist, merge per document, apply here, write back what changed. */
export async function runSync(fetcher?: typeof fetch): Promise<void> {
  const state = useSync.getState();
  if (!state.token || state.status === "syncing") return;
  useSync.setState({ status: "syncing", error: undefined });
  try {
    const gist = await findOrCreateGist(state.token, state.gistId, fetcher);
    const result = await syncWith(
      gistRemote(state.token, gist.id, fetcher),
      useSync.getState().base,
      useSync.getState().updated,
    );
    useSync.setState({
      gistId: gist.id,
      gistUrl: gist.url,
      ...result,
      lastSync: Date.now(),
      status: "idle",
    });
  } catch (e) {
    useSync.setState({ status: "error", error: e instanceof GistError ? e.kind : "other" });
  }
}
