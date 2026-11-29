import type { Org } from "@gamedev-org-kit/schema";
import { type IDBPDatabase, openDB } from "idb";
import { clearHistory, useDocs } from "./docStore";

/**
 * Browser autosave for user org charts (ADR 0001: IndexedDB is a cache, not the source of truth).
 * Files saved to disk are the source of truth; drafts only protect against a closed tab.
 * Every call is wrapped: storage can be unavailable (private mode, blocked, quota).
 */

const DB_NAME = "gamedev-org-kit";
const STORE = "drafts";

let dbPromise: Promise<IDBPDatabase> | undefined;

function db() {
  dbPromise ??= openDB(DB_NAME, 1, {
    upgrade(database) {
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE, { keyPath: "id" });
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

export async function loadDrafts(): Promise<Org[]> {
  try {
    const all = await (await db()).getAll(STORE);
    return all.filter(looksLikeOrg);
  } catch {
    return [];
  }
}

async function saveDraft(org: Org) {
  try {
    await (await db()).put(STORE, org);
  } catch {
    // Autosave is best-effort.
  }
}

async function deleteDraft(id: string) {
  try {
    await (await db()).delete(STORE, id);
  } catch {
    // Autosave is best-effort.
  }
}

/** Loads saved drafts into the store, then keeps IndexedDB in sync with every change. */
export async function startDraftSync(): Promise<void> {
  const drafts = await loadDrafts();
  if (drafts.length > 0) {
    useDocs.setState({ docs: Object.fromEntries(drafts.map((org) => [org.id, org])) });
  }
  clearHistory();

  // Ask the browser not to evict our storage under pressure. Best-effort.
  navigator.storage?.persist?.().catch(() => {});

  let pending: ReturnType<typeof setTimeout> | undefined;
  let lastSaved = useDocs.getState().docs;

  useDocs.subscribe(({ docs }) => {
    clearTimeout(pending);
    pending = setTimeout(() => {
      for (const [id, org] of Object.entries(docs)) {
        if (lastSaved[id] !== org) void saveDraft(org);
      }
      for (const id of Object.keys(lastSaved)) {
        if (!(id in docs)) void deleteDraft(id);
      }
      lastSaved = docs;
    }, 400);
  });
}
