import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Org, Plan, Process, Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { computePlan } from "./plan";
import { parsePlanYaml } from "./plan-file";
import { addMonths, applyWhatIf, isNoWhatIf, NO_WHAT_IF } from "./plan-whatif";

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
const compute = (plan: Plan) => computePlan(plan, solo, milestone, roles);

describe("applyWhatIf", () => {
  it("changes nothing with the levers at rest, and never touches the plan given", () => {
    const before = structuredClone(example);
    expect(applyWhatIf(example, NO_WHAT_IF)).toEqual(example);
    expect(isNoWhatIf(NO_WHAT_IF)).toBe(true);
    applyWhatIf(example, { ...NO_WHAT_IF, duration: 2, staffCost: 2 });
    expect(example).toEqual(before);
  });

  it("stretches every phase, keeping cycles at one or more", () => {
    const longer = applyWhatIf(
      {
        ...example,
        phases: [
          { phase: "a", months: 3 },
          { phase: "b", weeks: 6 },
          { phase: "c", cycles: 1, cycleWeeks: 2 },
        ],
      },
      { ...NO_WHAT_IF, duration: 1.5 },
    );
    expect(longer.phases).toEqual([
      { phase: "a", months: 4.5 },
      { phase: "b", weeks: 9 },
      { phase: "c", cycles: 2, cycleWeeks: 2 },
    ]);
    const shorter = applyWhatIf(longer, { ...NO_WHAT_IF, duration: 0.25 });
    expect(shorter.phases[2]?.cycles).toBe(1);
  });

  it("moves the plan's money the way the levers say", () => {
    const base = compute(example);
    const pricier = compute(applyWhatIf(example, { ...NO_WHAT_IF, staffCost: 1.5 }));
    expect(pricier.totals.staff).toBeCloseTo(base.totals.staff * 1.5, -2);
    expect(pricier.totals.fixed).toBe(base.totals.fixed);

    const noTools = compute(applyWhatIf(example, { ...NO_WHAT_IF, fixedCost: 0 }));
    expect(noTools.totals.fixed).toBe(0);

    const funded = compute(
      applyWhatIf(example, { ...NO_WHAT_IF, extraFunding: 10_000_000 }, "추가"),
    );
    expect(funded.totals.income).toBe(base.totals.income + 10_000_000);
    expect(funded.months.at(-1)?.balance).toBe((base.months.at(-1)?.balance ?? 0) + 10_000_000);
  });

  it("starts later, leaving funding in its own months", () => {
    const later = applyWhatIf(example, { ...NO_WHAT_IF, delayMonths: 3 });
    expect(later.start).toBe(addMonths(example.start, 3));
    expect(later.funding).toEqual(example.funding);
    expect(compute(later).end).toBe(addMonths(compute(example).end ?? "", 3));
  });

  it("adds months across years", () => {
    expect(addMonths("2027-11", 3)).toBe("2028-02");
    expect(addMonths("2027-01", 0)).toBe("2027-01");
  });
});
