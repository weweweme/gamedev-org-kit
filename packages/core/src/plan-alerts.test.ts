import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Org, Plan, Process, Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { computePlan } from "./plan";
import { alertKey, planAlerts, weekSummary } from "./plan-alerts";
import { planDigest } from "./plan-digest";
import { addPhaseTasks, setActualSpend, updatePhaseTask } from "./plan-edit";
import { parsePlanYaml } from "./plan-file";
import { comparePlanProgress } from "./plan-progress";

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

describe("planAlerts", () => {
  const kinds = (plan: Plan, today: string) => planAlerts(report(plan, today)).map((a) => a.kind);

  it("says the launch moved when a phase finished late", () => {
    const alerts = planAlerts(report(example, "2027-03-15"));
    expect(alerts).toContainEqual({ kind: "launch-later", days: 7, projectedEnd: "2028-07-07" });
    // 4% over the plan is not worth an alert.
    expect(alerts.map((a) => a.kind)).not.toContain("over-budget");
  });

  it("reminds about last month's spending once spending is being recorded", () => {
    expect(planAlerts(report(example, "2027-04-10"))).toContainEqual({
      kind: "spending-missing",
      month: "2027-03",
    });
  });

  it("mentions a phase ending within a week, and a phase running over first", () => {
    expect(planAlerts(report(example, "2027-05-27"))).toContainEqual({
      kind: "phase-ending",
      phase: "vertical-slice",
      plannedEnd: "2027-05-31",
      days: 4,
      openTasks: 2,
    });
    const late = kinds(example, "2027-07-10");
    expect(late.indexOf("overdue")).toBeLessThan(late.indexOf("launch-later"));
  });

  it("flags spending more than 10% over the plan, and money running out before launch", () => {
    const heavy = setActualSpend(example, "2027-01", 50_000_000);
    const alerts = planAlerts(report(heavy, "2027-03-15"));
    expect(alerts).toContainEqual(expect.objectContaining({ kind: "over-budget", months: 2 }));
    const out = report(heavy, "2027-03-15");
    if ((out.projectedBalanceAtEnd ?? 0) < 0 && (out.plannedBalanceAtEnd ?? 0) >= 0)
      expect(alerts[0]?.kind).toBe("runs-out");
  });

  it("stays quiet for a plan whose progress is not recorded", () => {
    const { progress: _p, ...fresh } = example;
    expect(kinds(fresh, "2027-07-10")).toEqual([]);
  });

  it("keys an alert by what it says, so a dismissed one returns when its news changes", () => {
    const a = { kind: "launch-later", days: 7, projectedEnd: "2028-07-07" } as const;
    expect(alertKey("p", a)).toBe(alertKey("p", { ...a, days: 7 }));
    expect(alertKey("p", a)).not.toBe(alertKey("p", { ...a, projectedEnd: "2028-07-20" }));
  });
});

describe("weekSummary", () => {
  it("covers Monday to Sunday with the running phase, the next end and what finished", () => {
    expect(weekSummary(report(example, "2027-02-07"))).toEqual({
      from: "2027-02-01",
      to: "2027-02-07",
      current: [
        { phase: "vertical-slice", daysLeft: 113, tasks: { total: 3, done: 1, doing: 1, late: 0 } },
      ],
      next: { phase: "vertical-slice", plannedEnd: "2027-05-31" },
      finished: ["milestone-planning"],
      slipDays: 7,
      spendingVariance: 250_000 / 6_300_000,
    });
  });
});

describe("phases in order", () => {
  it("does not start the next phase while the one before it is unfinished", () => {
    // Vertical slice was due 2027-05-31 and is not done; production was planned from June.
    const out = report(example, "2027-07-10");
    expect(out.phases.map((p) => p.status).slice(0, 3)).toEqual(["done", "overdue", "upcoming"]);
    expect(weekSummary(out).current).toEqual([
      { phase: "vertical-slice", daysLeft: -40, tasks: { total: 3, done: 1, doing: 1, late: 0 } },
    ]);
  });
});

describe("work items", () => {
  it("count per phase and in total, and make a plan count as tracked", () => {
    const out = report(example, "2027-03-15");
    expect(out.phases.find((p) => p.phaseId === "vertical-slice")?.tasks).toEqual({
      total: 3,
      done: 1,
      doing: 1,
      late: 0,
    });
    expect(out.phases.find((p) => p.phaseId === "launch-prep")?.tasks.total).toBe(0);
    expect(out.tasks).toEqual({ total: 3, done: 1, doing: 1, late: 0 });
    const { progress: _p, ...fresh } = example;
    const tracked = addPhaseTasks(fresh, "vertical-slice", ["slice"]);
    expect(report(tracked, "2027-03-15").hasProgress).toBe(true);
  });

  it("leave open-item counts off alerts once everything is done", () => {
    let plan = example;
    for (const task of plan.progress?.tasks ?? [])
      plan = updatePhaseTask(plan, task.id, { status: "done" });
    const ending = planAlerts(report(plan, "2027-05-27")).find((a) => a.kind === "phase-ending");
    expect(ending).toEqual({
      kind: "phase-ending",
      phase: "vertical-slice",
      plannedEnd: "2027-05-31",
      days: 4,
    });
    expect(planAlerts(report(example, "2027-07-10"))).toContainEqual(
      expect.objectContaining({ kind: "overdue", phase: "vertical-slice", openTasks: 2 }),
    );
  });
});

describe("late work items", () => {
  it("count once past their own due date, and raise one alert per phase", () => {
    const plan = updatePhaseTask(
      updatePhaseTask(example, "task-2", { due: "2027-03-01" }),
      "task-1",
      { due: "2027-02-01" }, // done already: never late
    );
    const before = report(plan, "2027-03-01");
    expect(before.tasks.late).toBe(0);
    const after = report(plan, "2027-03-02");
    expect(after.phases.find((p) => p.phaseId === "vertical-slice")?.tasks.late).toBe(1);
    expect(planAlerts(after)).toContainEqual({
      kind: "tasks-late",
      phase: "vertical-slice",
      count: 1,
    });
    expect(alertKey("p", { kind: "tasks-late", phase: "vertical-slice", count: 2 })).toBe(
      "p:tasks-late:vertical-slice:2",
    );
    expect(
      updatePhaseTask(plan, "task-2", { due: undefined }).progress?.tasks?.[1],
    ).not.toHaveProperty("due");
  });
});

describe("planDigest", () => {
  it("keeps what the server needs to write summaries: names, dates, finishes, work counts", () => {
    const digest = planDigest(example, computePlan(example, solo, milestone, roles), milestone);
    expect(digest.concurrent).toBe(false);
    expect(digest.name.ko).toBeTruthy();
    expect(digest.phases.map((p) => p.id)).toEqual([
      "milestone-planning",
      "vertical-slice",
      "production-milestone",
      "launch-prep",
      "live-update",
    ]);
    expect(digest.phases[0]).toMatchObject({
      start: "2027-01-01",
      end: "2027-01-31",
      done: "2027-02-07",
      tasks: { total: 0, done: 0 },
    });
    expect(digest.phases[1]).toMatchObject({
      name: { ko: "버티컬 슬라이스", en: "Vertical slice" },
      tasks: { total: 3, done: 1 },
    });
    expect(digest.phases[1]).not.toHaveProperty("done");
    // Plain JSON: no money, no people.
    expect(JSON.stringify(digest)).not.toMatch(/amount|people|salary/);
  });
});
