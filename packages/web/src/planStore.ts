import type { Plan } from "@gamedev-org-kit/schema";
import { create } from "zustand";

/** Project plans ("계획"), kept in the browser like user charts and processes. */
interface PlanDocState {
  docs: Record<string, Plan>;
  /** Plan open in the Plan tab. */
  planId: string | undefined;
  apply: (id: string, edit: (plan: Plan) => Plan) => void;
  put: (plan: Plan) => void;
  remove: (id: string) => void;
  open: (id: string | undefined) => void;
}

export const usePlans = create<PlanDocState>()((set) => ({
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
}));

export function useCurrentPlan(): Plan | undefined {
  return usePlans((s) => (s.planId ? s.docs[s.planId] : undefined));
}
