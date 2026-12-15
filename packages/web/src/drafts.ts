import type { Org, Plan, Process } from "@gamedev-org-kit/schema";
import { type IDBPDatabase, openDB } from "idb";
import type { StoreApi, UseBoundStore } from "zustand";
import { clearHistory, useDocs } from "./docStore";
import { clearPlanHistory, usePlans } from "./planStore";
import { clearProcessHistory, useProcessDocs } from "./processDocStore";
import { perWorkspace } from "./workspace";

/**
 * Browser autosave for user org charts (ADR 0001: IndexedDB is a cache, not the source of truth).
 * Files saved to disk are the source of truth; drafts only protect against a closed tab.
 * Every call is wrapped: storage can be unavailable (private mode, blocked, quota).
 */

/** Each workspace (own, or a team's) has its own database. */
const DB_NAME = perWorkspace("gamedev-org-kit", "--");
const STORE = "drafts";
const PROCESS_STORE = "processDrafts";
const PLAN_STORE = "planDrafts";

let dbPromise: Promise<IDBPDatabase> | undefined;

function db() {
  dbPromise ??= openDB(DB_NAME, 3, {
    upgrade(database) {
      for (const name of [STORE, PROCESS_STORE, PLAN_STORE]) {
        if (!database.objectStoreNames.contains(name)) {
          database.createObjectStore(name, { keyPath: "id" });
        }
      }
    },
  });
  return dbPromise;
}

const looksLikeOrg = (value: unknown): value is Org =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Org).id === "string" &&
  Array.isArray((value as Org).nodes);

const looksLikeProcess = (value: unknown): value is Process =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Process).id === "string" &&
  Array.isArray((value as Process).phases);

const looksLikePlan = (value: unknown): value is Plan =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Plan).id === "string" &&
  typeof (value as Plan).org === "string" &&
  Array.isArray((value as Plan).phases);

async function loadAll<T>(store: string, guard: (value: unknown) => value is T): Promise<T[]> {
  try {
    const all = await (await db()).getAll(store);
    return all.filter(guard);
  } catch {
    return [];
  }
}

export const loadDrafts = () => loadAll(STORE, looksLikeOrg);

export interface WorkspaceDocs {
  orgs: Org[];
  processes: Process[];
  plans: Plan[];
}

/** The documents saved in the user's own workspace, read from another workspace (to copy them). */
export async function readOwnWorkspace(): Promise<WorkspaceDocs> {
  const empty: WorkspaceDocs = { orgs: [], processes: [], plans: [] };
  try {
    // Open without a version: never create or upgrade the own database from a team's workspace.
    const own = await openDB("gamedev-org-kit");
    try {
      const read = async <T>(store: string, guard: (value: unknown) => value is T) =>
        own.objectStoreNames.contains(store) ? (await own.getAll(store)).filter(guard) : [];
      return {
        orgs: await read(STORE, looksLikeOrg),
        processes: await read(PROCESS_STORE, looksLikeProcess),
        plans: await read(PLAN_STORE, looksLikePlan),
      };
    } finally {
      own.close();
    }
  } catch {
    return empty;
  }
}

async function saveDraft(store: string, value: { id: string }) {
  try {
    await (await db()).put(store, value);
  } catch {
    // Autosave is best-effort.
  }
}

async function deleteDraft(store: string, id: string) {
  try {
    await (await db()).delete(store, id);
  } catch {
    // Autosave is best-effort.
  }
}

const flushers: (() => Promise<void>)[] = [];

/** Writes any change still waiting in the pause below, e.g. before leaving the page. */
export async function flushDrafts(): Promise<void> {
  await Promise.all(flushers.map((flush) => flush()));
}

/** Writes changed and removed docs to IndexedDB, batched after a short pause. */
function syncStore<T extends { id: string }>(
  store: string,
  docsStore: UseBoundStore<StoreApi<{ docs: Record<string, T> }>>,
) {
  let pending: ReturnType<typeof setTimeout> | undefined;
  let lastSaved = docsStore.getState().docs;
  const write = async () => {
    clearTimeout(pending);
    pending = undefined;
    const { docs } = docsStore.getState();
    const before = lastSaved;
    lastSaved = docs;
    const writes: Promise<void>[] = [];
    for (const [id, doc] of Object.entries(docs)) {
      if (before[id] !== doc) writes.push(saveDraft(store, doc));
    }
    for (const id of Object.keys(before)) {
      if (!(id in docs)) writes.push(deleteDraft(store, id));
    }
    await Promise.all(writes);
  };
  flushers.push(() => (pending ? write() : Promise.resolve()));
  docsStore.subscribe(() => {
    clearTimeout(pending);
    pending = setTimeout(() => void write(), 400);
  });
}

/** Loads saved drafts into the stores, then keeps IndexedDB in sync with every change. */
export async function startDraftSync(): Promise<void> {
  const [drafts, processDrafts, planDrafts] = await Promise.all([
    loadDrafts(),
    loadAll(PROCESS_STORE, looksLikeProcess),
    loadAll(PLAN_STORE, looksLikePlan),
  ]);
  if (drafts.length > 0) {
    useDocs.setState({ docs: Object.fromEntries(drafts.map((org) => [org.id, org])) });
  }
  if (processDrafts.length > 0) {
    useProcessDocs.setState({ docs: Object.fromEntries(processDrafts.map((p) => [p.id, p])) });
  }
  if (planDrafts.length > 0) {
    usePlans.setState({
      docs: Object.fromEntries(planDrafts.map((p) => [p.id, p])),
      planId: planDrafts[0]?.id,
    });
  }
  clearHistory();
  clearProcessHistory();
  clearPlanHistory();

  // Ask the browser not to evict our storage under pressure. Best-effort.
  navigator.storage?.persist?.().catch(() => {});

  syncStore(STORE, useDocs);
  syncStore(PROCESS_STORE, useProcessDocs);
  syncStore(PLAN_STORE, usePlans);
  // Leaving the page within the pause would otherwise drop the last edit.
  window.addEventListener("pagehide", () => void flushDrafts());
}
