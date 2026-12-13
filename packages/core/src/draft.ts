import type { Org, Plan, PlanPhaseEntry, Process, Role } from "@gamedev-org-kit/schema";
import { DEFAULT_CURRENCY } from "./plan";

/**
 * A first plan from a few answers: team size, method, how long, and money. Rule-based, so it
 * works offline; the AI helper fills the same answers from a one-line description.
 */

export type TeamSize = "solo" | "tiny" | "indie" | "mid" | "large";

export interface DraftAnswers {
  size: TeamSize;
  /** Org chart id; when absent the size picks a template. */
  org?: string;
  /** Process id; when absent the size picks a method. */
  process?: string;
  /** Months until launch. */
  devMonths: number;
  /** Months of live operation after launch (0 for none). */
  liveMonths: number;
  start: string;
  /** Average monthly cost per person for everyone on staff. */
  salary?: number;
  /** Money available at the start. */
  budget?: number;
}

/** Template org chart per team size. */
export const ORG_FOR_SIZE: Record<TeamSize, string> = {
  solo: "solo",
  tiny: "indie-puzzle",
  indie: "indie",
  mid: "standard",
  large: "large",
};

/** A sensible method per team size: lighter for small teams, staged agile for bigger ones. */
export const PROCESS_FOR_SIZE: Record<TeamSize, string> = {
  solo: "milestone",
  tiny: "milestone",
  indie: "scrum",
  mid: "agile-stages",
  large: "agile-stages",
};

/** Phases that happen after launch; they get the live months instead of a share of development. */
const LIVE_PHASES = new Set(["live", "live-update", "live-ops"]);

/** Relative size of known phases within development. Unknown ones: 3 if repeating, else 1. */
const PHASE_WEIGHT: Record<string, number> = {
  concept: 1,
  "milestone-planning": 0.5,
  "backlog-setup": 0.5,
  requirements: 1,
  "technical-design": 1,
  "vertical-slice": 2,
  "pre-production": 2.5,
  production: 5,
  "production-milestone": 6,
  sprint: 8,
  build: 5,
  testing: 1.5,
  alpha: 1.5,
  beta: 1,
  "post-production": 2,
  "launch-prep": 1.5,
  launch: 0.5,
  release: 0.5,
};

const SPRINT_WEEKS = 2;
const WEEKS_PER_MONTH = 4.35;

/** Phases run as two-week sprints: repeating phases named as sprints. */
function isSprint(phase: Process["phases"][number]): boolean {
  if (!phase.repeats) return false;
  const names = [phase.id, ...Object.values(phase.name)].join(" ").toLowerCase();
  return names.includes("sprint") || names.includes("스프린트");
}

/** Whole months that add up to `total`, split by weight (largest remainder). */
function splitMonths(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0 || total <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    out[i] = (out[i] ?? 0) + 1;
    left--;
  }
  return out;
}

/** Phase lengths: development months spread over the phases, sprints as two-week cycles. */
export function draftPhases(
  process: Process,
  devMonths: number,
  liveMonths: number,
): PlanPhaseEntry[] {
  if (process.concurrent) {
    const months = Math.max(0, devMonths + liveMonths);
    return process.phases.map((phase) => ({ phase: phase.id, months }));
  }
  const dev = process.phases.filter((phase) => !LIVE_PHASES.has(phase.id));
  const months = splitMonths(
    Math.max(0, devMonths),
    dev.map((phase) => PHASE_WEIGHT[phase.id] ?? (phase.repeats ? 3 : 1)),
  );
  const devMonthsOf = new Map(dev.map((phase, i) => [phase.id, months[i] ?? 0]));
  return process.phases.map((phase): PlanPhaseEntry => {
    if (LIVE_PHASES.has(phase.id)) return { phase: phase.id, months: Math.max(0, liveMonths) };
    const m = devMonthsOf.get(phase.id) ?? 0;
    if (isSprint(phase) && m > 0)
      return {
        phase: phase.id,
        // Round down so sprints never push launch past the months asked for.
        cycles: Math.max(1, Math.floor((m * WEEKS_PER_MONTH) / SPRINT_WEEKS)),
        cycleWeeks: SPRINT_WEEKS,
      };
    return { phase: phase.id, months: m };
  });
}

/** Every role held by a staff position (not a team box, not optional) in the chart. */
export function staffRoles(org: Org, rolesById: ReadonlyMap<string, Role>): string[] {
  const out = new Set<string>();
  const walk = (nodes: Org["nodes"]) => {
    for (const node of nodes) {
      const group = rolesById.get(node.role)?.isGroup ?? false;
      if (!node.optional && (!group || node.headcount !== undefined)) out.add(node.role);
      walk(node.children ?? []);
    }
  };
  walk(org.nodes);
  return [...out];
}

/** A complete first plan from the answers, for the given chart and process. */
export function draftPlan(
  answers: DraftAnswers,
  {
    id,
    name,
    fundingName,
    org,
    process,
    rolesById,
  }: {
    id: string;
    name: Plan["name"];
    /** Name for the starting money, in the UI language. */
    fundingName: string;
    org: Org;
    process: Process;
    rolesById: ReadonlyMap<string, Role>;
  },
): Plan {
  const plan: Plan = {
    schemaVersion: 1,
    id,
    name,
    org: org.id,
    process: process.id,
    currency: DEFAULT_CURRENCY,
    start: answers.start,
    phases: draftPhases(process, answers.devMonths, answers.liveMonths),
  };
  if (answers.salary)
    plan.roleRates = staffRoles(org, rolesById).map((role) => ({
      role,
      monthly: answers.salary ?? 0,
    }));
  if (answers.budget)
    plan.funding = [{ name: fundingName, amount: answers.budget, month: answers.start }];
  return plan;
}

/** What the AI helper returns: the same answers the form asks for, plus a short note. */
export interface AiDraft {
  answers: Omit<DraftAnswers, "start"> & { start?: string };
  /** One or two sentences on why, in the user's language. */
  note: string;
}

const SIZES: readonly TeamSize[] = ["solo", "tiny", "indie", "mid", "large"];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Checks what the model filled in and keeps only what fits: known sizes, chart and process ids
 * that exist here, whole months in range, positive amounts. Anything else falls back to the
 * size's defaults or is left out.
 */
export function readAiDraft(
  input: unknown,
  { orgIds, processIds }: { orgIds: readonly string[]; processIds: readonly string[] },
): AiDraft {
  const data = (typeof input === "object" && input !== null ? input : {}) as Record<
    string,
    unknown
  >;
  const size = SIZES.includes(data.size as TeamSize) ? (data.size as TeamSize) : "indie";
  const whole = (value: unknown, max: number) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.max(0, Math.min(max, Math.round(value)))
      : undefined;
  const amount = (value: unknown) => {
    const n = whole(value, 1e13);
    return n ? n : undefined;
  };
  const org =
    typeof data.org === "string" && orgIds.includes(data.org) ? data.org : ORG_FOR_SIZE[size];
  const process =
    typeof data.process === "string" && processIds.includes(data.process)
      ? data.process
      : PROCESS_FOR_SIZE[size];
  const salary = amount(data.salary);
  const budget = amount(data.budget);
  const start = typeof data.start === "string" && MONTH.test(data.start) ? data.start : undefined;
  return {
    answers: {
      size,
      org,
      process,
      devMonths: whole(data.devMonths, 120) ?? 12,
      liveMonths: whole(data.liveMonths, 120) ?? 0,
      ...(start ? { start } : {}),
      ...(salary ? { salary } : {}),
      ...(budget ? { budget } : {}),
    },
    note: typeof data.note === "string" ? data.note.slice(0, 600) : "",
  };
}
