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
import { roles } from "../data";
import { clearHistory, uniqueDocId, useDocs } from "../docStore";
import { uiLocale } from "../files";
import i18n from "../i18n";
import { clearPlanHistory, usePlans } from "../planStore";
import { clearProcessHistory, useProcessDocs } from "../processDocStore";

/**
 * Brings this browser's documents and one remote copy together. Where the remote copy lives (a
 * GitHub Gist, the account server) is behind `Remote`; the per-document merge is core's planSync.
 */

export type Doc = Org | Process | Plan;

export interface RemoteSnapshot {
  /** What the remote holds now, per document (hash undefined = deleted). */
  state: SyncState;
  /** The remote documents themselves, not yet validated. */
  docs: Map<SyncKey, unknown>;
}

export interface Remote {
  read(): Promise<RemoteSnapshot>;
  /** Saves `puts` and deletes `deletes`; `next` is what the remote holds afterwards. */
  write(puts: Map<SyncKey, Doc>, deletes: SyncKey[], next: SyncState): Promise<void>;
}

export interface SyncSummary {
  pushed: number;
  pulled: number;
  deleted: number;
  conflicts: number;
}

export interface SyncResult {
  base: SyncState;
  updated: Record<SyncKey, number>;
  summary: SyncSummary;
}

// --- the three document stores, seen as one map of SyncKey → document ---

interface DocStore {
  getState: () => { docs: Record<string, Doc> };
  setState: (partial: { docs: Record<string, Doc> }) => void;
  subscribe: (
    listener: (state: { docs: Record<string, Doc> }, prev: { docs: Record<string, Doc> }) => void,
  ) => void;
}
const stores: Record<SyncKind, DocStore> = {
  org: useDocs as unknown as DocStore,
  process: useProcessDocs as unknown as DocStore,
  plan: usePlans as unknown as DocStore,
};
const kinds = Object.keys(stores) as SyncKind[];

export function localDocs(): Map<SyncKey, Doc> {
  const out = new Map<SyncKey, Doc>();
  for (const kind of kinds) {
    for (const [id, doc] of Object.entries(stores[kind].getState().docs))
      out.set(syncKey(kind, id), doc);
  }
  return out;
}

export function validDoc(kind: SyncKind, doc: unknown): doc is Doc {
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

/**
 * Puts a document here as if the user had made it (copied from another workspace, or an earlier
 * version brought back), so it is saved and synced like any edit. A new document whose id is taken
 * gets a fresh id; `replace` overwrites the document with the same id instead.
 */
export function putAsEdit(kind: SyncKind, doc: Doc, options: { replace?: boolean } = {}): SyncKey {
  const taken = Object.keys(stores[kind].getState().docs);
  const id = options.replace || !taken.includes(doc.id) ? doc.id : uniqueDocId(doc.id, taken);
  const key = syncKey(kind, id);
  putDoc(key, { ...doc, id } as Doc);
  return key;
}

type ChangeListener = (keys: SyncKey[]) => void;
const listeners = new Set<ChangeListener>();
let tracking = false;

/** Calls `listener` with the documents the user changed here (not the ones a sync brought in). */
export function onLocalChange(listener: ChangeListener): () => void {
  listeners.add(listener);
  if (!tracking) {
    tracking = true;
    for (const kind of kinds) {
      stores[kind].subscribe((state, prev) => {
        if (applying || state.docs === prev.docs) return;
        const ids = new Set([...Object.keys(state.docs), ...Object.keys(prev.docs)]);
        const keys = [...ids]
          .filter((id) => state.docs[id] !== prev.docs[id])
          .map((id) => syncKey(kind, id));
        if (keys.length) for (const l of listeners) l(keys);
      });
    }
  }
  return () => listeners.delete(listener);
}

/** One full sync against `remote`, starting from what both sides held last time (`base`). */
export async function syncWith(
  remote: Remote,
  base: SyncState,
  updated: Record<SyncKey, number>,
  options: { readOnly?: boolean } = {},
): Promise<SyncResult> {
  const snapshot = await remote.read();
  const remoteState = snapshot.state;
  if (options.readOnly) return mirror(snapshot, updated);

  const docs = localDocs();
  const local: SyncState = {};
  for (const [key, doc] of docs)
    local[key] = { hash: contentHash(doc), updatedAt: updated[key] ?? 0 };

  const actions = planSync(local, remoteState, base);
  const puts = new Map<SyncKey, Doc>();
  const deletes: SyncKey[] = [];
  const next: SyncState = { ...remoteState };
  const nextUpdated = { ...updated };
  const summary: SyncSummary = { pushed: 0, pulled: 0, deleted: 0, conflicts: 0 };
  let pulledAny = false;

  const push = (key: SyncKey, doc: Doc, at: number) => {
    puts.set(key, doc);
    next[key] = { hash: contentHash(doc), updatedAt: at };
    nextUpdated[key] = at;
    summary.pushed++;
  };
  const pull = (key: SyncKey): boolean => {
    const doc = snapshot.docs.get(key);
    if (!validDoc(splitSyncKey(key).kind, doc)) return false;
    putDoc(key, doc);
    nextUpdated[key] = remoteState[key]?.updatedAt ?? 0;
    pulledAny = true;
    summary.pulled++;
    return true;
  };

  applying = true;
  try {
    for (const action of actions) {
      const key = action.key;
      const mine = docs.get(key);
      if (action.type === "push" && mine) push(key, mine, local[key]?.updatedAt || Date.now());
      else if (action.type === "pull") pull(key);
      else if (action.type === "delete-remote") {
        deletes.push(key);
        next[key] = { hash: undefined, updatedAt: Date.now() };
        summary.deleted++;
      } else if (action.type === "delete-local") {
        removeDoc(key);
        delete nextUpdated[key];
        summary.deleted++;
      } else if (action.type === "conflict" && mine) {
        summary.conflicts++;
        const theirs = snapshot.docs.get(key);
        if (action.winner === "local") {
          if (validDoc(splitSyncKey(key).kind, theirs)) {
            const copy = keepCopy(key, theirs, i18n.t("sync.otherDevice"));
            const copyDoc = localDocs().get(copy);
            if (copyDoc) push(copy, copyDoc, Date.now());
          }
          push(key, mine, local[key]?.updatedAt || Date.now());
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

  if (puts.size || deletes.length) await remote.write(puts, deletes, next);
  return { base: next, updated: nextUpdated, summary };
}

/** Read only (a viewer of a team): make this browser hold exactly what the remote holds. */
function mirror(snapshot: RemoteSnapshot, updated: Record<SyncKey, number>): SyncResult {
  const summary: SyncSummary = { pushed: 0, pulled: 0, deleted: 0, conflicts: 0 };
  const nextUpdated = { ...updated };
  const docs = localDocs();
  let pulledAny = false;
  applying = true;
  try {
    for (const [key, state] of Object.entries(snapshot.state) as [SyncKey, SyncState[SyncKey]][]) {
      const theirs = snapshot.docs.get(key);
      const mine = docs.get(key);
      if (!state?.hash || !validDoc(splitSyncKey(key).kind, theirs)) continue;
      if (!mine || contentHash(mine) !== state.hash) {
        putDoc(key, theirs);
        nextUpdated[key] = state.updatedAt;
        summary.pulled++;
        pulledAny = true;
      }
    }
    for (const key of docs.keys()) {
      if (!snapshot.state[key]?.hash) {
        removeDoc(key);
        delete nextUpdated[key];
        summary.deleted++;
      }
    }
  } finally {
    applying = false;
  }
  if (pulledAny || summary.deleted) {
    clearHistory();
    clearProcessHistory();
    clearPlanHistory();
    const plans = usePlans.getState();
    if (!plans.planId || !plans.docs[plans.planId]) plans.open(Object.keys(plans.docs)[0]);
  }
  return { base: { ...snapshot.state }, updated: nextUpdated, summary };
}
