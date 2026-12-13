import type { Plan } from "@gamedev-org-kit/schema";
import { temporal } from "zundo";
import { create, useStore } from "zustand";

/** Project plans ("계획"), kept in the browser like user charts and processes, with undo. */
interface PlanDocState {
  docs: Record<string, Plan>;
  /** Plan open in the Plan tab. */
  planId: string | undefined;
  apply: (id: string, edit: (plan: Plan) => Plan) => void;
  put: (plan: Plan) => void;
  remove: (id: string) => void;
  open: (id: string | undefined) => void;
}

export const usePlans = create<PlanDocState>()(
  temporal(
    (set) => ({
      docs: {},
      planId: undefined,
      apply: (id, edit) =>
        set(({ docs }) => {
          const current = docs[id];
          if (!current) return {};
          const next = edit(current);
          return next === current ? {} : { docs: { ...docs, [id]: next } };
        }),
      put: (plan) => set(({ docs }) => ({ docs: { ...docs, [plan.id]: plan }, planId: plan.id })),
      remove: (id) =>
        set(({ docs, planId }) => {
          const { [id]: _removed, ...rest } = docs;
          return { docs: rest, planId: planId === id ? Object.keys(rest)[0] : planId };
        }),
      open: (planId) => set({ planId }),
    }),
    {
      limit: 100,
      // Only the documents are history; switching plans is not an edit.
      partialize: ({ docs }) => ({ docs }),
      equality: (a, b) => a.docs === b.docs,
      // Group rapid changes (typing a number) into one undo step.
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

export const undoPlan = () => usePlans.temporal.getState().undo();
export const redoPlan = () => usePlans.temporal.getState().redo();
export const clearPlanHistory = () => usePlans.temporal.getState().clear();
export const useCanUndoPlan = () => useStore(usePlans.temporal, (s) => s.pastStates.length > 0);
export const useCanRedoPlan = () => useStore(usePlans.temporal, (s) => s.futureStates.length > 0);

export function useCurrentPlan(): Plan | undefined {
  return usePlans((s) => (s.planId ? s.docs[s.planId] : undefined));
}
