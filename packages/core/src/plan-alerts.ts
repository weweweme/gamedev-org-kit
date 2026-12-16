import type { PlanProgressReport, TaskCounts } from "./plan-progress";

/**
 * What needs attention in a plan whose progress is being recorded, and a summary of the week.
 * Only plans with something recorded raise alerts: an old plan nobody tracks stays quiet.
 * Pure: `today` comes from the report.
 */

export type PlanAlert =
  | { kind: "overdue"; phase: string; plannedEnd: string; days: number; openTasks?: number }
  | { kind: "launch-later"; days: number; projectedEnd: string }
  | { kind: "over-budget"; percent: number; amount: number; months: number }
  | { kind: "runs-out"; balance: number }
  | { kind: "spending-missing"; month: string }
  | { kind: "tasks-late"; phase: string; count: number }
  | {
      kind: "phase-ending";
      phase: string;
      plannedEnd: string;
      days: number;
      /** Work items not done yet, when the phase has any. */
      openTasks?: number;
    };

/** Most pressing first. */
const ORDER: PlanAlert["kind"][] = [
  "runs-out",
  "overdue",
  "launch-later",
  "over-budget",
  "spending-missing",
  "phase-ending",
];

/** Spending more than this share above the plan is worth saying. */
const OVER_BUDGET = 0.1;
/** A phase ending within this many days is mentioned. */
const ENDING_SOON = 7;

const DAY = 86_400_000;
const days = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

/**
 * A key that stays the same while the alert says the same thing, so a dismissed alert comes back
 * only when its news changes (a later launch date, another month over budget).
 */
export function alertKey(planId: string, alert: PlanAlert): string {
  switch (alert.kind) {
    case "overdue":
      return `${planId}:overdue:${alert.phase}`;
    case "launch-later":
      return `${planId}:launch:${alert.projectedEnd}`;
    case "over-budget":
      return `${planId}:budget:${alert.months}`;
    case "runs-out":
      return `${planId}:runs-out`;
    case "spending-missing":
      return `${planId}:spending:${alert.month}`;
    case "phase-ending":
      return `${planId}:ending:${alert.phase}`;
    case "tasks-late":
      // More items running late brings it back after it was dismissed.
      return `${planId}:tasks-late:${alert.phase}:${alert.count}`;
  }
}

export function planAlerts(report: PlanProgressReport): PlanAlert[] {
  if (!report.hasProgress) return [];
  const today = report.today;
  const alerts: PlanAlert[] = [];

  for (const phase of report.phases) {
    const open = phase.tasks.total - phase.tasks.done;
    const openTasks = open > 0 ? { openTasks: open } : {};
    if (phase.status === "overdue" && phase.plannedEnd)
      alerts.push({
        kind: "overdue",
        phase: phase.phaseId,
        plannedEnd: phase.plannedEnd,
        days: phase.slipDays ?? 0,
        ...openTasks,
      });
    if (phase.status === "in-progress" && phase.plannedEnd) {
      const left = days(today, phase.plannedEnd);
      if (left <= ENDING_SOON)
        alerts.push({
          kind: "phase-ending",
          phase: phase.phaseId,
          plannedEnd: phase.plannedEnd,
          days: left,
          ...openTasks,
        });
    }
    if (phase.tasks.late)
      alerts.push({ kind: "tasks-late", phase: phase.phaseId, count: phase.tasks.late });
  }

  if (report.slipDays > 0 && report.projectedEnd)
    alerts.push({ kind: "launch-later", days: report.slipDays, projectedEnd: report.projectedEnd });

  const over = report.actualToDate - report.plannedToDate;
  if (
    report.recordedMonths &&
    report.plannedToDate > 0 &&
    over > report.plannedToDate * OVER_BUDGET
  )
    alerts.push({
      kind: "over-budget",
      amount: over,
      percent: Math.round((over / report.plannedToDate) * 100),
      months: report.recordedMonths,
    });

  if (
    report.projectedBalanceAtEnd !== undefined &&
    report.projectedBalanceAtEnd < 0 &&
    (report.plannedBalanceAtEnd ?? 0) >= 0
  )
    alerts.push({ kind: "runs-out", balance: report.projectedBalanceAtEnd });

  // Once spending is being recorded, last month's figure is due.
  if (report.recordedMonths) {
    const month = today.slice(0, 7);
    const last = new Date(Date.parse(`${month}-01T00:00:00Z`) - DAY).toISOString().slice(0, 7);
    const row = report.spending.find((r) => r.month === last);
    if (row && row.actual === undefined) alerts.push({ kind: "spending-missing", month: last });
  }

  return alerts.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

export interface WeekSummary {
  /** Monday to Sunday of the week holding `today`. */
  from: string;
  to: string;
  /** The phase(s) running today, with days left (negative when past their end) and work items. */
  current: { phase: string; daysLeft: number; tasks: TaskCounts }[];
  /** The next planned end after today, if any. */
  next: { phase: string; plannedEnd: string } | undefined;
  /** Phases finished this week. */
  finished: string[];
  slipDays: number;
  /** Spending against plan over recorded months, as a share (0.08 = 8% over). */
  spendingVariance: number | undefined;
}

export function weekSummary(report: PlanProgressReport): WeekSummary {
  const today = report.today;
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - weekday * DAY)
    .toISOString()
    .slice(0, 10);
  const to = new Date(Date.parse(`${from}T00:00:00Z`) + 6 * DAY).toISOString().slice(0, 10);
  const current = report.phases
    .filter((p) => (p.status === "in-progress" || p.status === "overdue") && p.plannedEnd)
    .map((p) => ({
      phase: p.phaseId,
      daysLeft: days(today, p.plannedEnd as string),
      tasks: p.tasks,
    }));
  const next = report.phases
    .filter((p) => p.status !== "done" && p.plannedEnd && p.plannedEnd >= today)
    .sort((a, b) => (a.plannedEnd ?? "").localeCompare(b.plannedEnd ?? ""))[0];
  const finished = report.phases
    .filter((p) => p.done && p.done >= from && p.done <= to)
    .map((p) => p.phaseId);
  return {
    from,
    to,
    current,
    next: next?.plannedEnd ? { phase: next.phaseId, plannedEnd: next.plannedEnd } : undefined,
    finished,
    slipDays: report.slipDays,
    spendingVariance: report.plannedToDate
      ? (report.actualToDate - report.plannedToDate) / report.plannedToDate
      : undefined,
  };
}
