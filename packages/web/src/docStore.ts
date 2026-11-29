import type { Org } from "@gamedev-org-kit/schema";
import { temporal } from "zundo";
import { create, useStore } from "zustand";

/**
 * User-owned org charts ("내 조직도"). Templates in data/ stay read-only;
 * editing always happens on a copy kept here. History (undo/redo) covers `docs`.
 */
interface DocState {
  docs: Record<string, Org>;
  /** Replaces a document with the result of an edit. */
  apply: (id: string, edit: (org: Org) => Org) => void;
  put: (org: Org) => void;
  remove: (id: string) => void;
}

export const useDocs = create<DocState>()(
  temporal(
    (set) => ({
      docs: {},
      apply: (id, edit) =>
        set(({ docs }) => {
          const current = docs[id];
          if (!current) return {};
          const next = edit(current);
          return next === current ? {} : { docs: { ...docs, [id]: next } };
        }),
      put: (org) => set(({ docs }) => ({ docs: { ...docs, [org.id]: org } })),
      remove: (id) =>
        set(({ docs }) => {
          const { [id]: _removed, ...rest } = docs;
          return { docs: rest };
        }),
    }),
    {
      limit: 100,
      partialize: ({ docs }) => ({ docs }),
      // Group rapid changes (typing in a field) into one undo step.
      handleSet: (handleSet) => {
        let last = 0;
        return (state) => {
          const now = Date.now();
          if (now - last > 600) handleSet(state);
          last = now;
        };
      },
    },
  ),
);

export const undo = () => useDocs.temporal.getState().undo();
export const redo = () => useDocs.temporal.getState().redo();
export const clearHistory = () => useDocs.temporal.getState().clear();

export const useCanUndo = () => useStore(useDocs.temporal, (s) => s.pastStates.length > 0);
export const useCanRedo = () => useStore(useDocs.temporal, (s) => s.futureStates.length > 0);

/** "my-team", "my-team-2", ... not colliding with templates or existing docs. */
export function uniqueDocId(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
