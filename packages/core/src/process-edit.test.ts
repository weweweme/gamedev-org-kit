import type { Process, Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import {
  addPhase,
  copyProcess,
  importPhases,
  movePhase,
  removePhase,
  setPhaseRole,
  updatePhase,
  updateProcess,
} from "./process-edit";
import { parseProcessYaml, serializeProcess } from "./process-file";

const base: Process = {
  schemaVersion: 1,
  id: "flow",
  name: { ko: "흐름" },
  summary: { ko: "요약" },
  style: "sequential",
  phases: [
    {
      id: "plan",
      name: { ko: "기획" },
      goal: { ko: "목표" },
      roles: [
        { role: "pd", involvement: "lead" },
        { role: "qa", involvement: "support" },
      ],
      gate: { criteria: [{ ko: "합의" }], decidedBy: ["pd", "qa"] },
    },
    { id: "build", name: { ko: "제작" }, goal: { ko: "만든다" } },
  ],
  sources: [{ title: "x" }],
};

const roles: Role[] = ["pd", "qa"].map((id) => ({
  schemaVersion: 1,
  id,
  name: { ko: id },
  discipline: "production",
  summary: { ko: id },
}));

describe("process editing", () => {
  it("copies without sources and updates top-level fields", () => {
    const copy = copyProcess(base, "mine", { ko: "내 프로세스" });
    expect(copy).toMatchObject({ id: "mine", name: { ko: "내 프로세스" } });
    expect(copy.sources).toBeUndefined();
    expect(updateProcess(copy, { style: "iterative" }).style).toBe("iterative");
    expect(base.id).toBe("flow");
  });

  it("adds, moves, and removes phases", () => {
    const { process, phaseId } = addPhase(base, "plan", {
      name: { ko: "검증" },
      goal: { ko: "g" },
    });
    expect(process.phases.map((p) => p.id)).toEqual(["plan", phaseId, "build"]);
    expect(addPhase(process, null, { name: { ko: "x" }, goal: { ko: "y" } }).phaseId).toBe(
      "phase-2",
    );
    expect(movePhase(process, "build", -1).phases.map((p) => p.id)).toEqual([
      "plan",
      "build",
      phaseId,
    ]);
    expect(movePhase(process, "plan", -1)).toBe(process);
    expect(removePhase(process, phaseId).phases).toHaveLength(2);
    expect(() =>
      removePhase({ ...base, phases: [base.phases[1] as Process["phases"][number]] }, "build"),
    ).toThrow();
  });

  it("updates phase fields and drops empty optional ones", () => {
    let process = updatePhase(base, "build", {
      repeats: true,
      typicalDuration: { ko: "2주" },
      deliverables: [{ ko: "빌드" }, { ko: " " }],
      gateCriteria: [{ ko: "통과" }],
    });
    expect(process.phases[1]).toMatchObject({
      repeats: true,
      typicalDuration: { ko: "2주" },
      deliverables: [{ ko: "빌드" }],
      gate: { criteria: [{ ko: "통과" }] },
    });
    process = updatePhase(process, "build", {
      repeats: false,
      typicalDuration: { ko: "" },
      deliverables: null,
      gateCriteria: [],
    });
    expect(process.phases[1]).toEqual({
      id: "build",
      name: { ko: "제작" },
      goal: { ko: "만든다" },
    });
    expect(updatePhase(base, "plan", { gateDecidedBy: ["pd"] }).phases[0]?.gate).toEqual({
      criteria: [{ ko: "합의" }],
      decidedBy: ["pd"],
    });
  });

  it("sets, changes, and removes roles, keeping order and cleaning the gate", () => {
    let process = setPhaseRole(base, "plan", "qa", "core");
    expect(process.phases[0]?.roles).toEqual([
      { role: "pd", involvement: "lead" },
      { role: "qa", involvement: "core" },
    ]);
    process = setPhaseRole(process, "plan", "qa", null);
    expect(process.phases[0]?.roles).toEqual([{ role: "pd", involvement: "lead" }]);
    expect(process.phases[0]?.gate?.decidedBy).toEqual(["pd"]);
    process = setPhaseRole(process, "build", "pd", "support");
    expect(process.phases[1]?.roles).toEqual([{ role: "pd", involvement: "support" }]);
    expect(setPhaseRole(process, "build", "pd", null).phases[1]?.roles).toBeUndefined();
  });

  it("round-trips through YAML with checks", () => {
    const result = parseProcessYaml(serializeProcess(base), roles);
    expect(result.ok).toBe(true);
    expect(result.referenceIssues).toEqual([]);
    const bad = parseProcessYaml(
      serializeProcess(setPhaseRole(base, "build", "ghost", "core")),
      roles,
    );
    expect(bad.referenceIssues.map((i) => i.message)).toEqual(['role "ghost" does not exist']);
    expect(parseProcessYaml("phases: [", roles).ok).toBe(false);
  });
});

describe("importPhases", () => {
  const kanban: Process = {
    schemaVersion: 1,
    id: "kanban",
    name: { ko: "칸반" },
    summary: { ko: "흐름" },
    style: "flow",
    concurrent: true,
    phases: [
      {
        id: "plan",
        name: { ko: "접수" },
        goal: { ko: "g" },
        roles: [{ role: "pd", involvement: "support" }],
      },
      {
        id: "doing",
        name: { ko: "진행" },
        goal: { ko: "g" },
        repeats: true,
        roles: [
          { role: "pd", involvement: "lead" },
          { role: "qa", involvement: "core" },
        ],
      },
    ],
  };

  it("copies phases after a given phase, renaming clashing ids, and marks the mix hybrid", () => {
    const mixed = importPhases(base, kanban, ["plan", "doing"], { after: "plan" });
    expect(mixed.phases.map((p) => p.id)).toEqual(["plan", "plan-2", "doing", "build"]);
    expect(mixed.style).toBe("hybrid");
    expect(mixed.concurrent).toBeUndefined();
    expect(base.phases).toHaveLength(2);
  });

  it("merges a concurrent model into one phase holding every role at its highest involvement", () => {
    const mixed = importPhases(base, kanban, ["plan", "doing"], { merge: true });
    const merged = mixed.phases.at(-1);
    expect(merged).toMatchObject({ id: "kanban", name: { ko: "칸반" }, repeats: true });
    expect(merged?.roles).toEqual([
      { role: "pd", involvement: "lead" },
      { role: "qa", involvement: "core" },
    ]);
  });

  it("leaves the process alone when nothing is picked", () => {
    expect(importPhases(base, kanban, [])).toBe(base);
  });
});
