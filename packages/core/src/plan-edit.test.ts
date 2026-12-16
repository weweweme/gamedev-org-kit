import type { Plan } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import {
  addListItem,
  addPhaseTasks,
  removeListItem,
  removePhaseTask,
  setPhaseDone,
  setPhaseDuration,
  setPhaseMonths,
  setRate,
  setRateForRole,
  updateListItem,
  updatePhaseTask,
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

describe("phase work items", () => {
  it("adds items with fresh ids, skipping blanks and titles the phase already has", () => {
    let plan = addPhaseTasks(base, "a", ["Core loop", "  ", "Art pass"], "lead");
    plan = addPhaseTasks(plan, "a", ["Core loop", "Playtest"]);
    plan = addPhaseTasks(plan, "b", ["Core loop"]);
    expect(plan.progress?.tasks).toEqual([
      { id: "task-1", phase: "a", title: "Core loop", owner: "lead", status: "todo" },
      { id: "task-2", phase: "a", title: "Art pass", owner: "lead", status: "todo" },
      { id: "task-3", phase: "a", title: "Playtest", status: "todo" },
      { id: "task-4", phase: "b", title: "Core loop", status: "todo" },
    ]);
  });

  it("changes status, title and owner, and clears the owner", () => {
    let plan = addPhaseTasks(base, "a", ["Core loop"], "lead");
    plan = updatePhaseTask(plan, "task-1", { status: "doing", title: " Loop v2 " });
    expect(plan.progress?.tasks?.[0]).toMatchObject({ status: "doing", title: "Loop v2" });
    plan = updatePhaseTask(plan, "task-1", { title: "  " });
    expect(plan.progress?.tasks?.[0]?.title).toBe("Loop v2");
    plan = updatePhaseTask(plan, "task-1", { owner: undefined });
    expect(plan.progress?.tasks?.[0]).not.toHaveProperty("owner");
  });

  it("drops the progress block when the last item goes and nothing else is recorded", () => {
    const plan = addPhaseTasks(base, "a", ["Core loop"]);
    expect(removePhaseTask(plan, "task-1")).not.toHaveProperty("progress");
    const done = setPhaseDone(plan, "a", "2027-02-01");
    expect(removePhaseTask(done, "task-1").progress).toEqual({
      phases: [{ phase: "a", done: "2027-02-01" }],
    });
  });
});
