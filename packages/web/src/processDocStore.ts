import type { Process } from "@gamedev-org-kit/schema";
import { temporal } from "zundo";
import { create, useStore } from "zustand";
import { processes } from "./data";
import { useView } from "./store";

/**
 * User-owned process models ("내 프로세스"), like docStore.ts for org charts.
 * Templates in data/processes stay read-only; editing happens on a copy kept here.
 */
interface ProcessDocState {
  docs: Record<string, Process>;
  apply: (id: string, edit: (process: Process) => Process) => void;
  put: (process: Process) => void;
  remove: (id: string) => void;
}

export const useProcessDocs = create<ProcessDocState>()(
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
      put: (process) => set(({ docs }) => ({ docs: { ...docs, [process.id]: process } })),
      remove: (id) =>
        set(({ docs }) => {
          const { [id]: _removed, ...rest } = docs;
          return { docs: rest };
        }),
    }),
    {
      limit: 100,
      partialize: ({ docs }) => ({ docs }),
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

export const undoProcess = () => useProcessDocs.temporal.getState().undo();
export const redoProcess = () => useProcessDocs.temporal.getState().redo();
export const clearProcessHistory = () => useProcessDocs.temporal.getState().clear();
export const useCanUndoProcess = () =>
  useStore(useProcessDocs.temporal, (s) => s.pastStates.length > 0);
export const useCanRedoProcess = () =>
  useStore(useProcessDocs.temporal, (s) => s.futureStates.length > 0);

/** The process selected in the Process tab: a user doc if one has that id, else a template. */
export function useCurrentProcess(): { process: Process | undefined; editable: boolean } {
  const processId = useView((s) => s.processId);
  const doc = useProcessDocs((s) => s.docs[processId]);
  if (doc) return { process: doc, editable: true };
  return { process: processes.find((p) => p.id === processId), editable: false };
}

/** True when the Process tab is in edit mode on a user process. */
export function useEditingProcess(): boolean {
  const mode = useView((s) => s.processMode);
  const { editable } = useCurrentProcess();
  return mode === "edit" && editable;
}
