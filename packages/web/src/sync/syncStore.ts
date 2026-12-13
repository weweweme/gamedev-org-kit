import {
  checkOrg,
  checkPlan,
  checkProcess,
  contentHash,
  planSync,
  type SyncKey,
  type SyncKind,
  type SyncState,
  splitSyncKey,
  syncKey,
} from "@gamedev-org-kit/core";
import type { LocalizedText, Org, Plan, Process } from "@gamedev-org-kit/schema";
import { create } from "zustand";
import { roles } from "../data";
import { clearHistory, uniqueDocId, useDocs } from "../docStore";
import { uiLocale } from "../files";
import i18n from "../i18n";
import { clearPlanHistory, usePlans } from "../planStore";
import { clearProcessHistory, useProcessDocs } from "../processDocStore";
import { findOrCreateGist, GistError, MANIFEST_FILE, readGist, writeGist } from "./gist";

/**
 * Keeps the user's charts, processes, and plans in step with a private GitHub Gist, so the same
 * work shows up on every device. The merge itself is core's planSync; this file moves documents.
 */

const STORAGE = "gamedev-org-kit:sync";
const AUTO_DELAY = 8_000;
const FOCUS_INTERVAL = 60_000;

type Doc = Org | Process | Plan;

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

export interface SyncSummary {
  pushed: number;
  pulled: number;
  deleted: number;
  conflicts: number;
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

// --- the three document stores, seen as one map of SyncKey → document ---

interface DocStore<T> {
  getState: () => { docs: Record<string, T> };
  setState: (partial: { docs: Record<string, T> }) => void;
}
const stores: Record<SyncKind, DocStore<Doc>> = {
  org: useDocs as unknown as DocStore<Doc>,
  process: useProcessDocs as unknown as DocStore<Doc>,
  plan: usePlans as unknown as DocStore<Doc>,
};

function localDocs(): Map<SyncKey, Doc> {
  const out = new Map<SyncKey, Doc>();
  for (const kind of Object.keys(stores) as SyncKind[]) {
    for (const [id, doc] of Object.entries(stores[kind].getState().docs))
      out.set(syncKey(kind, id), doc);
  }
  return out;
}

const fileOf = (key: SyncKey) => {
  const { kind, id } = splitSyncKey(key);
  return `${kind}--${encodeURIComponent(id)}.json`;
};
const keyOf = (file: string): SyncKey | undefined => {
  const match = /^(org|process|plan)--(.+)\.json$/.exec(file);
  return match ? syncKey(match[1] as SyncKind, decodeURIComponent(match[2] ?? "")) : undefined;
};

function valid(kind: SyncKind, doc: unknown): doc is Doc {
  const locale = uiLocale();
  if (kind === "org") return checkOrg(doc, roles, locale).schemaIssues.length === 0;
  if (kind === "process") return checkProcess(doc, roles, locale).schemaIssues.length === 0;
  return checkPlan(doc, locale).length === 0;
}

let applying = false;

function putDoc(key: SyncKey, doc: Doc) {
  const { kind, id } = splitSyncKey(key);
  const store = stores[kind];
  store.setState({ docs: { ...store.getState().docs, [id]: { ...doc, id } } });
}

function removeDoc(key: SyncKey) {
  const { kind, id } = splitSyncKey(key);
  const store = stores[kind];
  const { [id]: _gone, ...rest } = store.getState().docs;
  store.setState({ docs: rest });
}

/** Saves `doc` under a new id with a suffix on its name, so a losing side of a conflict is kept. */
function keepCopy(key: SyncKey, doc: Doc, suffix: string): SyncKey {
  const { kind, id } = splitSyncKey(key);
  const taken = Object.keys(stores[kind].getState().docs);
  const copyId = uniqueDocId(`${id}-copy`, taken);
  const name = Object.fromEntries(
    Object.entries(doc.name).map(([lang, text]) => [lang, `${text} (${suffix})`]),
  ) as LocalizedText;
  const copyKey = syncKey(kind, copyId);
  putDoc(copyKey, { ...doc, id: copyId, name } as Doc);
  return copyKey;
}

let timer: ReturnType<typeof setTimeout> | undefined;
function scheduleSync() {
  if (!useSync.getState().token) return;
  clearTimeout(timer);
  timer = setTimeout(() => void runSync(), AUTO_DELAY);
}

/** Notes when each document changes here, and syncs a little after the user stops editing. */
export function startSyncTracking(): void {
  for (const kind of Object.keys(stores) as SyncKind[]) {
    const store = stores[kind] as unknown as {
      subscribe: (
        listener: (
          state: { docs: Record<string, Doc> },
          prev: { docs: Record<string, Doc> },
        ) => void,
      ) => void;
    };
    store.subscribe((state, prev) => {
      if (applying || state.docs === prev.docs) return;
      const now = Date.now();
      const updated = { ...useSync.getState().updated };
      const ids = new Set([...Object.keys(state.docs), ...Object.keys(prev.docs)]);
      for (const id of ids) if (state.docs[id] !== prev.docs[id]) updated[syncKey(kind, id)] = now;
      useSync.setState({ updated });
      scheduleSync();
    });
  }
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

/** One full sync: read the gist, merge per document, apply here, write back what changed. */
export async function runSync(fetcher?: typeof fetch): Promise<void> {
  const state = useSync.getState();
  if (!state.token || state.status === "syncing") return;
  useSync.setState({ status: "syncing", error: undefined });
  try {
    const gist = await findOrCreateGist(state.token, state.gistId, fetcher);
    const files = await readGist(state.token, gist.id, fetcher);

    let remote: SyncState = {};
    try {
      remote = (JSON.parse(files[MANIFEST_FILE] ?? "{}") as { docs?: SyncState }).docs ?? {};
    } catch {
      remote = {};
    }
    const remoteDocs = new Map<SyncKey, unknown>();
    for (const [file, text] of Object.entries(files)) {
      const key = keyOf(file);
      if (!key) continue;
      try {
        const doc = JSON.parse(text);
        remoteDocs.set(key, doc);
        // A file the manifest does not list (edited by hand): take it as is.
        if (!remote[key]) remote[key] = { hash: contentHash(doc), updatedAt: 0 };
      } catch {
        // Unreadable file: leave it alone.
      }
    }

    const docs = localDocs();
    const { updated } = useSync.getState();
    const local: SyncState = {};
    for (const [key, doc] of docs)
      local[key] = { hash: contentHash(doc), updatedAt: updated[key] ?? 0 };

    const actions = planSync(local, remote, useSync.getState().base);
    const changes: Record<string, string | null> = {};
    const nextRemote: SyncState = { ...remote };
    const nextUpdated = { ...updated };
    const summary: SyncSummary = { pushed: 0, pulled: 0, deleted: 0, conflicts: 0 };
    let pulledAny = false;

    const push = (key: SyncKey, doc: Doc, at: number) => {
      changes[fileOf(key)] = JSON.stringify(doc, null, 2);
      nextRemote[key] = { hash: contentHash(doc), updatedAt: at };
      nextUpdated[key] = at;
      summary.pushed++;
    };
    const pull = (key: SyncKey): boolean => {
      const doc = remoteDocs.get(key);
      if (!valid(splitSyncKey(key).kind, doc)) return false;
      putDoc(key, doc);
      nextUpdated[key] = remote[key]?.updatedAt ?? 0;
      pulledAny = true;
      summary.pulled++;
      return true;
    };

    applying = true;
    try {
      for (const action of actions) {
        const key = action.key;
        const mine = docs.get(key);
        if (action.type === "push" && mine) push(key, mine, local[key]?.updatedAt ?? Date.now());
        else if (action.type === "pull") pull(key);
        else if (action.type === "delete-remote") {
          changes[fileOf(key)] = null;
          nextRemote[key] = { hash: undefined, updatedAt: Date.now() };
          summary.deleted++;
        } else if (action.type === "delete-local") {
          removeDoc(key);
          delete nextUpdated[key];
          summary.deleted++;
        } else if (action.type === "conflict" && mine) {
          summary.conflicts++;
          const theirs = remoteDocs.get(key);
          if (action.winner === "local") {
            if (valid(splitSyncKey(key).kind, theirs)) {
              const copy = keepCopy(key, theirs, i18n.t("sync.otherDevice"));
              const copyDoc = docs.get(copy) ?? localDocs().get(copy);
              if (copyDoc) push(copy, copyDoc, Date.now());
            }
            push(key, mine, local[key]?.updatedAt ?? Date.now());
          } else if (pull(key)) {
            const copy = keepCopy(key, mine, i18n.t("sync.thisDevice"));
            const copyDoc = localDocs().get(copy);
            if (copyDoc) push(copy, copyDoc, Date.now());
          }
        }
      }
    } finally {
      applying = false;
    }
    if (pulledAny) {
      clearHistory();
      clearProcessHistory();
      clearPlanHistory();
      // Open a plan if none is open yet (first sync on a new device).
      const plans = usePlans.getState();
      if (!plans.planId || !plans.docs[plans.planId]) plans.open(Object.keys(plans.docs)[0]);
    }

    if (Object.keys(changes).length) {
      changes[MANIFEST_FILE] = JSON.stringify({ version: 1, docs: nextRemote }, null, 2);
      await writeGist(state.token, gist.id, changes, fetcher);
    }
    useSync.setState({
      gistId: gist.id,
      gistUrl: gist.url,
      base: nextRemote,
      updated: nextUpdated,
      lastSync: Date.now(),
      status: "idle",
      summary,
    });
  } catch (e) {
    useSync.setState({ status: "error", error: e instanceof GistError ? e.kind : "other" });
  }
}
