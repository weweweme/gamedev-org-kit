import type { Plan } from "@gamedev-org-kit/schema";

/** Pure edits on a plan. Each returns a new plan; empty lists are dropped from the document. */

type ListKey = "contracts" | "fixedCosts" | "funding";
type Item<K extends ListKey> = NonNullable<Plan[K]>[number];

function withList<K extends ListKey>(plan: Plan, key: K, list: Item<K>[]): Plan {
  const next = { ...plan, [key]: list };
  if (list.length === 0) delete next[key];
  return next;
}

export function setPhaseMonths(plan: Plan, phase: string, months: number): Plan {
  const value = Math.max(0, Math.min(120, Math.round(months) || 0));
  const exists = plan.phases.some((entry) => entry.phase === phase);
  return {
    ...plan,
    phases: exists
      ? plan.phases.map((entry) => (entry.phase === phase ? { phase, months: value } : entry))
      : [...plan.phases, { phase, months: value }],
  };
}

/** Sets (or with undefined, clears) the monthly rate for a role or a single node. */
export function setRate(
  plan: Plan,
  target: { role: string } | { node: string },
  monthly: number | undefined,
): Plan {
  if ("role" in target) {
    const rest = (plan.roleRates ?? []).filter((rate) => rate.role !== target.role);
    const list = monthly === undefined ? rest : [...rest, { role: target.role, monthly }];
    const next: Plan = { ...plan, roleRates: list };
    if (!list.length) delete next.roleRates;
    return next;
  }
  const rest = (plan.nodeRates ?? []).filter((rate) => rate.node !== target.node);
  const list = monthly === undefined ? rest : [...rest, { node: target.node, monthly }];
  const next: Plan = { ...plan, nodeRates: list };
  if (!list.length) delete next.nodeRates;
  return next;
}

/** Sets a role rate and drops node rates on those nodes, so the role rate applies to all of them. */
export function setRateForRole(
  plan: Plan,
  role: string,
  nodeIds: readonly string[],
  monthly: number,
): Plan {
  const nodes = new Set(nodeIds);
  const kept = (plan.nodeRates ?? []).filter((r) => !nodes.has(r.node));
  const cleared: Plan = { ...plan, nodeRates: kept };
  if (!kept.length) delete cleared.nodeRates;
  return setRate(cleared, { role }, monthly);
}

export function addListItem<K extends ListKey>(plan: Plan, key: K, item: Item<K>): Plan {
  return withList(plan, key, [...((plan[key] ?? []) as Item<K>[]), item]);
}

export function updateListItem<K extends ListKey>(
  plan: Plan,
  key: K,
  index: number,
  patch: Partial<Item<K>>,
): Plan {
  return withList(
    plan,
    key,
    ((plan[key] ?? []) as Item<K>[]).map((item, i) => (i === index ? { ...item, ...patch } : item)),
  );
}

export function removeListItem<K extends ListKey>(plan: Plan, key: K, index: number): Plan {
  return withList(
    plan,
    key,
    ((plan[key] ?? []) as Item<K>[]).filter((_, i) => i !== index),
  );
}
