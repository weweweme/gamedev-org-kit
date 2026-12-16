import type { Plan } from "@gamedev-org-kit/schema";
import type { PlanResult } from "./plan";

/**
 * Plan against reality: when phases really finished, what was really spent, and what that means
 * for the launch date and the money left at launch. Pure: `today` is passed in.
 */

export type ProgressStatus = "done" | "overdue" | "in-progress" | "upcoming" | "no-time";

export interface ProgressPhase {
  phaseId: string;
  /** Planned last day, "YYYY-MM-DD", or undefined when the phase takes no time. */
  plannedEnd: string | undefined;
  /** The day it really ended, when recorded. */
  done: string | undefined;
  /**
   * Days late (positive) or early (negative): against the planned end when done; days past the
   * planned end so far when overdue; undefined otherwise.
   */
  slipDays: number | undefined;
  status: ProgressStatus;
  /** The phase's work items by status. */
  tasks: TaskCounts;
}

export interface TaskCounts {
  total: number;
  done: number;
  doing: number;
  /** Not done, and past their own due date. */
  late: number;
}

export interface ProgressSpendRow {
  month: string;
  planned: number;
  actual: number | undefined;
}

export interface PlanProgressReport {
  today: string;
  phases: ProgressPhase[];
  /** How far behind (positive) or ahead (negative) the schedule runs now, in days. */
  slipDays: number;
  plannedEnd: string | undefined;
  /** The planned last day moved by `slipDays`. */
  projectedEnd: string | undefined;
  /** Every month of the plan with its planned spend and, where recorded, the actual. */
  spending: ProgressSpendRow[];
  /** Planned and actual spend over the months that have an actual recorded. */
  plannedToDate: number;
  actualToDate: number;
  recordedMonths: number;
  /** Salaries and fixed costs for the extra days a late finish adds (0 when not late). */
  extraCost: number;
  /** Money left after the last month, as planned and as now expected. */
  plannedBalanceAtEnd: number | undefined;
  projectedBalanceAtEnd: number | undefined;
  /** All work items by status. */
  tasks: TaskCounts;
  /** True when anything has been recorded. */
  hasProgress: boolean;
}

const DAY = 86_400_000;
const AVERAGE_MONTH_DAYS = 365.25 / 12;
const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`);
const daysBetween = (from: string, to: string) => Math.round((toTime(to) - toTime(from)) / DAY);
const addDays = (date: string, days: number) =>
  new Date(toTime(date) + days * DAY).toISOString().slice(0, 10);

export function comparePlanProgress(
  plan: Plan,
  result: PlanResult,
  today: string,
): PlanProgressReport {
  const doneOf = new Map((plan.progress?.phases ?? []).map((entry) => [entry.phase, entry.done]));
  const actualOf = new Map(
    (plan.progress?.spending ?? []).map((entry) => [entry.month, entry.amount]),
  );

  const counts = new Map<string, TaskCounts>();
  for (const task of plan.progress?.tasks ?? []) {
    const c = counts.get(task.phase) ?? { total: 0, done: 0, doing: 0, late: 0 };
    c.total++;
    if (task.status === "done") c.done++;
    if (task.status === "doing") c.doing++;
    if (task.status !== "done" && task.due && task.due < today) c.late++;
    counts.set(task.phase, c);
  }

  const phases: ProgressPhase[] = result.phases.map((phase) => ({
    ...phaseStatus(phase.phaseId, phase.startDate, phase.endDate),
    tasks: counts.get(phase.phaseId) ?? { total: 0, done: 0, doing: 0, late: 0 },
  }));
  function phaseStatus(
    phaseId: string,
    startDate: string,
    plannedEnd: string | undefined,
  ): Omit<ProgressPhase, "tasks"> {
    const done = doneOf.get(phaseId);
    if (!plannedEnd) return { phaseId, plannedEnd, done, slipDays: undefined, status: "no-time" };
    if (done) {
      return {
        phaseId,
        plannedEnd,
        done,
        slipDays: daysBetween(plannedEnd, done),
        status: "done",
      };
    }
    if (today > plannedEnd) {
      return {
        phaseId,
        plannedEnd,
        done,
        slipDays: daysBetween(plannedEnd, today),
        status: "overdue",
      };
    }
    const status = today >= startDate ? "in-progress" : "upcoming";
    return { phaseId, plannedEnd, done, slipDays: undefined, status };
  }

  // Phases run one after another (unless the process runs them side by side): while one is
  // unfinished, the ones after it have not started, whatever their planned dates say.
  if (!result.concurrent) {
    let waiting = false;
    for (const [i, phase] of phases.entries()) {
      const started = phase.status === "in-progress" || phase.status === "overdue";
      if (waiting && started) phases[i] = { ...phase, slipDays: undefined, status: "upcoming" };
      else if (started) waiting = true;
    }
  }

  // Where the schedule stands: the latest finished phase's slip, or more if a phase runs over now.
  let slipDays = 0;
  let latestDone: ProgressPhase | undefined;
  for (const phase of phases) {
    if (
      phase.status === "done" &&
      (!latestDone || (phase.plannedEnd ?? "") > (latestDone.plannedEnd ?? ""))
    )
      latestDone = phase;
  }
  const candidates = [
    ...(latestDone?.slipDays !== undefined ? [latestDone.slipDays] : []),
    ...phases.filter((phase) => phase.status === "overdue").map((phase) => phase.slipDays ?? 0),
  ];
  if (candidates.length) slipDays = Math.max(...candidates);

  const plannedEnd = result.phases.reduce<string | undefined>(
    (last, phase) => (phase.endDate && (!last || phase.endDate > last) ? phase.endDate : last),
    undefined,
  );
  const projectedEnd = plannedEnd ? addDays(plannedEnd, slipDays) : undefined;

  const spending = result.months.map((row) => ({
    month: row.month,
    planned: row.spend,
    actual: actualOf.get(row.month),
  }));
  let plannedToDate = 0;
  let actualToDate = 0;
  let recordedMonths = 0;
  for (const row of spending) {
    if (row.actual === undefined) continue;
    plannedToDate += row.planned;
    actualToDate += row.actual;
    recordedMonths++;
  }

  const last = result.months[result.months.length - 1];
  const recurring = last ? last.staff + last.fixed : 0;
  const extraCost = slipDays > 0 ? Math.round((recurring * slipDays) / AVERAGE_MONTH_DAYS) : 0;
  const plannedBalanceAtEnd = last?.balance;
  const projectedBalanceAtEnd =
    plannedBalanceAtEnd === undefined
      ? undefined
      : plannedBalanceAtEnd - (actualToDate - plannedToDate) - extraCost;

  return {
    today,
    phases,
    slipDays,
    plannedEnd,
    projectedEnd,
    spending,
    plannedToDate,
    actualToDate,
    recordedMonths,
    extraCost,
    plannedBalanceAtEnd,
    projectedBalanceAtEnd,
    tasks: phases.reduce(
      (sum, p) => ({
        total: sum.total + p.tasks.total,
        done: sum.done + p.tasks.done,
        doing: sum.doing + p.tasks.doing,
        late: sum.late + p.tasks.late,
      }),
      { total: 0, done: 0, doing: 0, late: 0 },
    ),
    hasProgress: doneOf.size > 0 || actualOf.size > 0 || counts.size > 0,
  };
}
