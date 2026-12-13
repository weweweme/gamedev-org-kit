import type { Plan } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import {
  addListItem,
  removeListItem,
  setPhaseDuration,
  setPhaseMonths,
  setRate,
  setRateForRole,
  updateListItem,
} from "./plan-edit";

const base: Plan = {
  schemaVersion: 1,
  id: "p",
  name: { ko: "p" },
  org: "o",
  process: "q",
  start: "2027-01",
  phases: [{ phase: "a", months: 2 }],
};

describe("plan edits", () => {
  it("sets phase months, clamped to whole months", () => {
    expect(setPhaseMonths(base, "a", 3.6).phases).toEqual([{ phase: "a", months: 4 }]);
    expect(setPhaseMonths(base, "b", -1).phases).toEqual([
      { phase: "a", months: 2 },
      { phase: "b", months: 0 },
    ]);
  });

  it("switches a phase between months, weeks, and cycles", () => {
    expect(setPhaseDuration(base, "a", { weeks: 6 }).phases).toEqual([{ phase: "a", weeks: 6 }]);
    expect(setPhaseDuration(base, "a", { cycles: 20, cycleWeeks: 0 }).phases).toEqual([
      { phase: "a", cycles: 20, cycleWeeks: 1 },
    ]);
  });

  it("sets and clears role and node rates", () => {
    let plan = setRate(base, { role: "dev" }, 100);
    plan = setRate(plan, { node: "n1" }, 200);
    expect(plan).toMatchObject({
      roleRates: [{ role: "dev", monthly: 100 }],
      nodeRates: [{ node: "n1", monthly: 200 }],
    });
    plan = setRate(plan, { node: "n1" }, undefined);
    expect(plan.nodeRates).toBeUndefined();
  });

  it("applies a rate to a whole role, dropping its node overrides", () => {
    const plan = setRateForRole(
      setRate(setRate(base, { node: "n1" }, 1), { node: "n2" }, 2),
      "dev",
      ["n1"],
      300,
    );
    expect(plan.nodeRates).toEqual([{ node: "n2", monthly: 2 }]);
    expect(plan.roleRates).toEqual([{ role: "dev", monthly: 300 }]);
  });

  it("adds, updates, and removes list items, dropping empty lists", () => {
    let plan = addListItem(base, "fixedCosts", { name: "tools", monthly: 10 });
    plan = updateListItem(plan, "fixedCosts", 0, { monthly: 20 });
    expect(plan.fixedCosts).toEqual([{ name: "tools", monthly: 20 }]);
    plan = removeListItem(plan, "fixedCosts", 0);
    expect("fixedCosts" in plan).toBe(false);
  });
});
