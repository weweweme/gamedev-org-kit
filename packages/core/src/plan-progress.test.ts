import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Org, Plan, Process, Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { computePlan } from "./plan";
import { setActualSpend, setPhaseDone } from "./plan-edit";
import { parsePlanYaml } from "./plan-file";
import { comparePlanProgress } from "./plan-progress";
import { planHasCosts, stripPlanCosts } from "./plan-report";

// The solo tycoon example: planning (Jan 2027), vertical slice (Feb–May), production
// (Jun 2027–Mar 2028), launch prep (Apr–Jun 2028). Its progress: planning ended Feb 7, a week
// late; Jan and Feb spending recorded. Each month plans 3,000,000 salary + 150,000 tools.
const dataDir = join(import.meta.dirname, "..", "..", "..", "data");
const read = (path: string) => parseYaml(readFileSync(join(dataDir, path), "utf8"));
const roles = new Map(
  readdirSync(join(dataDir, "roles"))
    .filter((file) => file.endsWith(".yaml"))
    .map((file) => read(`roles/${file}`) as Role)
    .map((r) => [r.id, r] as const),
);
const solo = read("orgs/solo.yaml") as Org;
const milestone = read("processes/milestone.yaml") as Process;
const parsed = parsePlanYaml(
  readFileSync(
    join(import.meta.dirname, "..", "..", "schema", "examples", "plan.solo-tycoon.yaml"),
    "utf8",
  ),
);
if (!parsed.ok) throw new Error("example plan should parse");
const example = parsed.plan;
const report = (plan: Plan, today: string) =>
  comparePlanProgress(plan, computePlan(plan, solo, milestone, roles), today);

describe("comparePlanProgress", () => {
  it("carries a late finish forward to the launch date and the money left", () => {
    const out = report(example, "2027-03-15");
    expect(out.phases.map((p) => [p.phaseId, p.status, p.slipDays])).toEqual([
      ["milestone-planning", "done", 7],
      ["vertical-slice", "in-progress", undefined],
      ["production-milestone", "upcoming", undefined],
      ["launch-prep", "upcoming", undefined],
      // The process's live-update phase is not in this plan: it takes no time.
      ["live-update", "no-time", undefined],
    ]);
    expect(out.slipDays).toBe(7);
    expect(out.plannedEnd).toBe("2028-06-30");
    expect(out.projectedEnd).toBe("2028-07-07");
    expect(out).toMatchObject({
      plannedToDate: 6_300_000,
      actualToDate: 6_550_000,
      recordedMonths: 2,
      // 7 more days of salary and tools: 3,150,000 × 7 / (365.25 / 12)
      extraCost: 724_435,
      hasProgress: true,
    });
    expect(out.projectedBalanceAtEnd).toBe((out.plannedBalanceAtEnd ?? 0) - 250_000 - 724_435);
    expect(out.spending[0]).toEqual({ month: "2027-01", planned: 3_150_000, actual: 3_400_000 });
    expect(out.spending[2]).toEqual({ month: "2027-03", planned: 3_150_000, actual: undefined });
  });

  it("counts a phase running over now, even past the last finished one", () => {
    const out = report(example, "2027-07-10");
    expect(out.phases[1]).toMatchObject({ status: "overdue", slipDays: 40 });
    expect(out.slipDays).toBe(40);
  });

  it("moves the launch earlier when the latest phase finished early", () => {
    const early = setPhaseDone(example, "vertical-slice", "2027-05-20");
    const out = report(early, "2027-06-01");
    expect(out.phases[1]).toMatchObject({ status: "done", slipDays: -11 });
    expect(out.slipDays).toBe(-11);
    expect(out.projectedEnd).toBe("2028-06-19");
    expect(out.extraCost).toBe(0);
  });

  it("is empty for a plan with nothing recorded", () => {
    const { progress: _p, ...fresh } = example;
    const out = report(fresh, "2027-01-10");
    expect(out).toMatchObject({ hasProgress: false, slipDays: 0, recordedMonths: 0, extraCost: 0 });
    expect(out.projectedEnd).toBe(out.plannedEnd);
    expect(out.phases[0]?.status).toBe("in-progress");
  });
});

describe("progress edits", () => {
  it("records, replaces and clears finish dates and spending, dropping an empty record", () => {
    const { progress: _p, ...fresh } = example;
    let plan: Plan = setPhaseDone(fresh, "milestone-planning", "2027-02-01");
    plan = setPhaseDone(plan, "milestone-planning", "2027-02-03");
    plan = setActualSpend(plan, "2027-02", 10);
    plan = setActualSpend(plan, "2027-01", 20);
    expect(plan.progress).toEqual({
      phases: [{ phase: "milestone-planning", done: "2027-02-03" }],
      spending: [
        { month: "2027-01", amount: 20 },
        { month: "2027-02", amount: 10 },
      ],
    });
    plan = setPhaseDone(plan, "milestone-planning", undefined);
    plan = setActualSpend(plan, "2027-01", undefined);
    plan = setActualSpend(plan, "2027-02", undefined);
    expect("progress" in plan).toBe(false);
  });

  it("keeps finish dates but not spending when costs are stripped for sharing", () => {
    expect(stripPlanCosts(example).progress).toEqual({
      phases: example.progress?.phases,
      tasks: example.progress?.tasks,
    });
    const {
      progress: _p,
      roleRates: _r,
      nodeRates: _n,
      contracts: _c,
      fixedCosts: _f,
      funding: _u,
      ...bare
    } = example;
    expect(planHasCosts(bare)).toBe(false);
    expect(planHasCosts(setActualSpend(bare, "2027-01", 1))).toBe(true);
  });
});
