import type { Plan, PlanPhaseEntry } from "@gamedev-org-kit/schema";

/** Pure edits on a plan. Each returns a new plan; empty lists are dropped from the document. */

type ListKey = "contracts" | "fixedCosts" | "funding";
type Item<K extends ListKey> = NonNullable<Plan[K]>[number];

function withList<K extends ListKey>(plan: Plan, key: K, list: Item<K>[]): Plan {
  const next = { ...plan, [key]: list };
  if (list.length === 0) delete next[key];
  return next;
}

export type PhaseDuration =
  | { months: number }
  | { weeks: number }
  | { cycles: number; cycleWeeks: number };

const whole = (n: number, max: number, min = 0) => Math.max(min, Math.min(max, Math.round(n) || 0));

/** Sets how long a phase runs: months, weeks, or cycles × weeks per cycle. */
export function setPhaseDuration(plan: Plan, phase: string, duration: PhaseDuration): Plan {
  const entry: PlanPhaseEntry =
    "months" in duration
      ? { phase, months: whole(duration.months, 120) }
      : "weeks" in duration
        ? { phase, weeks: whole(duration.weeks, 520) }
        : {
            phase,
            cycles: whole(duration.cycles, 500),
            cycleWeeks: whole(duration.cycleWeeks, 26, 1),
          };
  const exists = plan.phases.some((e) => e.phase === phase);
  return {
    ...plan,
    phases: exists
      ? plan.phases.map((e) => (e.phase === phase ? entry : e))
      : [...plan.phases, entry],
  };
}

export function setPhaseMonths(plan: Plan, phase: string, months: number): Plan {
  return setPhaseDuration(plan, phase, { months });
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

/** Records the day a phase really finished, or clears it with undefined. */
export function setPhaseDone(plan: Plan, phase: string, done: string | undefined): Plan {
  const others = (plan.progress?.phases ?? []).filter((entry) => entry.phase !== phase);
  const phases = done ? [...others, { phase, done }] : others;
  return withProgress(plan, { ...plan.progress, phases });
}

/** Records what was really spent in a month, or clears it with undefined. */
export function setActualSpend(plan: Plan, month: string, amount: number | undefined): Plan {
  const others = (plan.progress?.spending ?? []).filter((entry) => entry.month !== month);
  const spending =
    amount === undefined
      ? others
      : [...others, { month, amount }].sort((a, b) => a.month.localeCompare(b.month));
  return withProgress(plan, { ...plan.progress, spending });
}

type WorkItem = NonNullable<NonNullable<Plan["progress"]>["tasks"]>[number];

/** Adds work items to a phase, skipping blank titles and ones the phase already has. */
export function addPhaseTasks(plan: Plan, phase: string, titles: string[], owner?: string): Plan {
  const tasks = [...(plan.progress?.tasks ?? [])];
  const taken = new Set(tasks.filter((t) => t.phase === phase).map((t) => t.title));
  let next =
    tasks.reduce((max, t) => Math.max(max, Number(/^task-(\d+)$/.exec(t.id)?.[1] ?? 0)), 0) + 1;
  for (const raw of titles) {
    const title = raw.trim().slice(0, 200);
    if (!title || taken.has(title)) continue;
    taken.add(title);
    tasks.push({ id: `task-${next++}`, phase, title, ...(owner ? { owner } : {}), status: "todo" });
  }
  return withProgress(plan, { ...plan.progress, tasks });
}

/** Changes a work item's title, owner or due date (undefined clears those two), or status. */
export function updatePhaseTask(
  plan: Plan,
  id: string,
  change: {
    title?: string;
    owner?: string | undefined;
    status?: WorkItem["status"];
    due?: string | undefined;
  },
): Plan {
  const tasks = (plan.progress?.tasks ?? []).map((task) => {
    if (task.id !== id) return task;
    const next: WorkItem = { ...task };
    const title = change.title?.trim();
    if (title) next.title = title.slice(0, 200);
    if (change.status) next.status = change.status;
    if ("owner" in change) {
      delete next.owner;
      if (change.owner) next.owner = change.owner;
    }
    if ("due" in change) {
      delete next.due;
      if (change.due && /^\d{4}-\d{2}-\d{2}$/.test(change.due)) next.due = change.due;
    }
    return next;
  });
  return withProgress(plan, { ...plan.progress, tasks });
}

export function removePhaseTask(plan: Plan, id: string): Plan {
  const tasks = (plan.progress?.tasks ?? []).filter((task) => task.id !== id);
  return withProgress(plan, { ...plan.progress, tasks });
}

function withProgress(plan: Plan, progress: NonNullable<Plan["progress"]>): Plan {
  const tidy: NonNullable<Plan["progress"]> = {};
  if (progress.phases?.length) tidy.phases = progress.phases;
  if (progress.spending?.length) tidy.spending = progress.spending;
  if (progress.tasks?.length) tidy.tasks = progress.tasks;
  const { progress: _old, ...rest } = plan;
  return tidy.phases || tidy.spending || tidy.tasks ? { ...rest, progress: tidy } : rest;
}
