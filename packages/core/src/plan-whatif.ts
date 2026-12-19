import type { Plan, PlanMonth } from "@gamedev-org-kit/schema";

/**
 * "만약에": the plan with a few levers moved, to see how runway and launch change before
 * committing to anything. Pure: the plan passed in is not touched, and the result is an ordinary
 * plan that computePlan works out (and that can be saved as a copy).
 */
export interface WhatIf {
  /** Every phase's length × this (1 = as planned). */
  duration: number;
  /** Every monthly salary (role and seat rates) × this. */
  staffCost: number;
  /** Every fixed monthly cost × this. */
  fixedCost: number;
  /** Money added in the plan's first month (after any delay). */
  extraFunding: number;
  /** Months the whole plan starts later; funding keeps its own months. */
  delayMonths: number;
}

export const NO_WHAT_IF: WhatIf = {
  duration: 1,
  staffCost: 1,
  fixedCost: 1,
  extraFunding: 0,
  delayMonths: 0,
};

export const isNoWhatIf = (w: WhatIf) =>
  (Object.keys(NO_WHAT_IF) as (keyof WhatIf)[]).every((k) => w[k] === NO_WHAT_IF[k]);

export function addMonths(month: PlanMonth, n: number): PlanMonth {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const i = y * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

export function applyWhatIf(plan: Plan, w: WhatIf, fundingName = "+"): Plan {
  const out = structuredClone(plan);
  const round = (n: number) => Math.round(n);
  if (w.duration !== 1) {
    out.phases = out.phases.map((p) => {
      const next = { ...p };
      if (p.months !== undefined) next.months = Math.round(p.months * w.duration * 10) / 10;
      if (p.weeks !== undefined) next.weeks = Math.round(p.weeks * w.duration);
      if (p.cycles !== undefined)
        next.cycles = p.cycles > 0 ? Math.max(1, Math.round(p.cycles * w.duration)) : 0;
      return next;
    });
  }
  if (w.staffCost !== 1) {
    if (out.roleRates)
      out.roleRates = out.roleRates.map((r) => ({ ...r, monthly: round(r.monthly * w.staffCost) }));
    if (out.nodeRates)
      out.nodeRates = out.nodeRates.map((r) => ({ ...r, monthly: round(r.monthly * w.staffCost) }));
  }
  if (w.fixedCost !== 1 && out.fixedCosts)
    out.fixedCosts = out.fixedCosts.map((c) => ({ ...c, monthly: round(c.monthly * w.fixedCost) }));
  if (w.delayMonths) out.start = addMonths(out.start, w.delayMonths);
  if (w.extraFunding > 0)
    out.funding = [
      ...(out.funding ?? []),
      { name: fundingName, amount: round(w.extraFunding), month: out.start },
    ];
  return out;
}
