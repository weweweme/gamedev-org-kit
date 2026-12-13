/**
 * Syncing the user's documents (org charts, processes, plans) with a remote copy.
 *
 * It is a three-way merge per document: what is here now (local), what the remote holds
 * (remote), and what both held after the last sync (base). Only the side that changed since the
 * base wins; when both changed, the newer edit wins and the other is kept as a copy, so nothing
 * is lost. The storage behind "remote" (a GitHub Gist today, an account server later) does not
 * matter here.
 */

export type SyncKind = "org" | "process" | "plan";

/** "org/my-team", "plan/my-plan", ... */
export type SyncKey = `${SyncKind}/${string}`;

export interface SyncEntry {
  /** Content hash; undefined for a deleted document. */
  hash: string | undefined;
  /** When it last changed, ms since epoch. */
  updatedAt: number;
}

export type SyncState = Record<SyncKey, SyncEntry>;

export type SyncAction =
  | { type: "push"; key: SyncKey }
  | { type: "pull"; key: SyncKey }
  | { type: "delete-remote"; key: SyncKey }
  | { type: "delete-local"; key: SyncKey }
  /** Both changed: `winner` side is kept under the key, the other side is saved as a copy. */
  | { type: "conflict"; key: SyncKey; winner: "local" | "remote" };

export const syncKey = (kind: SyncKind, id: string): SyncKey => `${kind}/${id}`;

export function splitSyncKey(key: SyncKey): { kind: SyncKind; id: string } {
  const slash = key.indexOf("/");
  return { kind: key.slice(0, slash) as SyncKind, id: key.slice(slash + 1) };
}

/** FNV-1a over the JSON text: cheap, stable, good enough to spot a change. */
export function contentHash(value: unknown): string {
  const text = JSON.stringify(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

const present = (entry: SyncEntry | undefined) => entry?.hash !== undefined;

/** What to do with each document to bring local and remote together. */
export function planSync(local: SyncState, remote: SyncState, base: SyncState): SyncAction[] {
  const keys = new Set([
    ...Object.keys(local),
    ...Object.keys(remote),
    ...Object.keys(base),
  ]) as Set<SyncKey>;
  const actions: SyncAction[] = [];
  for (const key of [...keys].sort()) {
    const l = local[key];
    const r = remote[key];
    const b = base[key];
    const lHash = l?.hash;
    const rHash = r?.hash;
    const bHash = b?.hash;
    if (lHash === rHash) continue;
    const localChanged = lHash !== bHash;
    const remoteChanged = rHash !== bHash;
    if (localChanged && !remoteChanged) {
      actions.push(present(l) ? { type: "push", key } : { type: "delete-remote", key });
    } else if (remoteChanged && !localChanged) {
      actions.push(present(r) ? { type: "pull", key } : { type: "delete-local", key });
    } else if (!present(l)) {
      // Deleted here, edited there: keep the edit.
      actions.push({ type: "pull", key });
    } else if (!present(r)) {
      // Edited here, deleted there: keep the edit.
      actions.push({ type: "push", key });
    } else {
      const winner = (l?.updatedAt ?? 0) >= (r?.updatedAt ?? 0) ? "local" : "remote";
      actions.push({ type: "conflict", key, winner });
    }
  }
  return actions;
}

/** The base to remember after a sync: every document as it now stands on both sides. */
export function syncedBase(local: SyncState, remote: SyncState, actions: SyncAction[]): SyncState {
  const base: SyncState = { ...remote };
  for (const action of actions) {
    const l = local[action.key];
    if (action.type === "push" || (action.type === "conflict" && action.winner === "local")) {
      if (l) base[action.key] = l;
    } else if (action.type === "delete-remote") {
      base[action.key] = { hash: undefined, updatedAt: l?.updatedAt ?? Date.now() };
    }
  }
  return base;
}
