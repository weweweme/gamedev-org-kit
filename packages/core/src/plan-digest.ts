import type { Plan, Process } from "@gamedev-org-kit/schema";
import { pickText } from "./org-view";
import type { PlanResult } from "./plan";

/**
 * What the server needs to write a plan's weekly summary and alerts without running the planner:
 * each phase's names and planned dates, when it really finished, and its work items. The app
 * uploads it whenever it syncs a tracked plan to a team (plan_digests); the server's
 * digest_phases() turns it into statuses for a given day, the same way comparePlanProgress does.
 */
export interface PlanDigest {
  name: { ko: string; en: string };
  /** True when the phases run side by side, so an unfinished one does not hold the next back. */
  concurrent: boolean;
  phases: {
    id: string;
    name: { ko: string; en: string };
    start: string;
    /** Missing when the phase takes no time. */
    end?: string;
    done?: string;
    /** Work item counts, and the due dates of those not done yet (so the server can tell late ones). */
    tasks: { total: number; done: number; due?: string[] };
  }[];
}

export function planDigest(plan: Plan, result: PlanResult, process: Process): PlanDigest {
  const both = (text: Parameters<typeof pickText>[0], fallback: string) => ({
    ko: pickText(text, "ko") || fallback,
    en: pickText(text, "en") || fallback,
  });
  const done = new Map((plan.progress?.phases ?? []).map((p) => [p.phase, p.done]));
  const tasks = plan.progress?.tasks ?? [];
  return {
    name: both(plan.name, plan.id),
    concurrent: result.concurrent,
    phases: result.phases.map((phase) => {
      const mine = tasks.filter((task) => task.phase === phase.phaseId);
      const finished = done.get(phase.phaseId);
      return {
        id: phase.phaseId,
        name: both(process.phases.find((p) => p.id === phase.phaseId)?.name, phase.phaseId),
        start: phase.startDate,
        ...(phase.endDate ? { end: phase.endDate } : {}),
        ...(finished ? { done: finished } : {}),
        tasks: workCounts(mine),
      };
    }),
  };
}

function workCounts(items: NonNullable<NonNullable<Plan["progress"]>["tasks"]>) {
  const due = items
    .filter((task) => task.status !== "done" && task.due)
    .map((task) => task.due as string)
    .sort();
  return {
    total: items.length,
    done: items.filter((task) => task.status === "done").length,
    ...(due.length ? { due } : {}),
  };
}
