import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Org, Process, Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  draftPhases,
  draftPlan,
  ORG_FOR_SIZE,
  PROCESS_FOR_SIZE,
  readAiDraft,
  staffRoles,
} from "./draft";
import { computePlan } from "./plan";

const dataDir = join(import.meta.dirname, "..", "..", "..", "data");
const load = <T>(dir: string) =>
  new Map(
    readdirSync(join(dataDir, dir))
      .filter((f) => f.endsWith(".yaml"))
      .map((f) => {
        const doc = parse(readFileSync(join(dataDir, dir, f), "utf8")) as T & { id: string };
        return [doc.id, doc] as const;
      }),
  );
const orgs = load<Org>("orgs");
const processes = load<Process>("processes");
const rolesById = load<Role>("roles");

describe("draft defaults", () => {
  it("points every size at a template and a method that exist", () => {
    for (const id of Object.values(ORG_FOR_SIZE)) expect(orgs.has(id)).toBe(true);
    for (const id of Object.values(PROCESS_FOR_SIZE)) expect(processes.has(id)).toBe(true);
  });
});

describe("draftPhases", () => {
  it("spreads development over the phases and gives live phases the live months", () => {
    const milestone = processes.get("milestone");
    if (!milestone) throw new Error("milestone");
    const phases = draftPhases(milestone, 18, 6);
    const months = phases.map((p) => p.months ?? 0);
    expect(phases.find((p) => p.phase === "live-update")).toEqual({
      phase: "live-update",
      months: 6,
    });
    expect(months.reduce((a, b) => a + b, 0)).toBe(24);
    // Production gets the biggest share.
    const production = phases.find((p) => p.phase === "production-milestone")?.months ?? 0;
    expect(production).toBe(Math.max(...months.slice(0, -1)));
  });

  it("turns sprint phases into two-week cycles", () => {
    const scrum = processes.get("scrum");
    if (!scrum) throw new Error("scrum");
    const sprint = draftPhases(scrum, 12, 0).find((p) => p.phase === "sprint");
    expect(sprint).toMatchObject({ cycleWeeks: 2 });
    expect(sprint?.cycles).toBeGreaterThan(15);
  });

  it("never runs past the months to launch, even with sprints", () => {
    for (const id of ["scrum", "agile-stages"]) {
      const process = processes.get(id);
      const org = orgs.get("standard");
      if (!process || !org) throw new Error(id);
      for (const devMonths of [6, 12, 18, 24, 36]) {
        const plan = draftPlan(
          { size: "mid", devMonths, liveMonths: 0, start: "2027-01" },
          { id: "d", name: { ko: "d" }, fundingName: "f", org, process, rolesById },
        );
        expect(computePlan(plan, org, process, rolesById).months.length).toBeLessThanOrEqual(
          devMonths,
        );
      }
    }
  });

  it("gives every phase of a concurrent process the whole span", () => {
    const kanban = processes.get("kanban");
    if (!kanban) throw new Error("kanban");
    expect(new Set(draftPhases(kanban, 10, 2).map((p) => p.months))).toEqual(new Set([12]));
  });
});

describe("draftPlan", () => {
  it("drafts a solo plan that computes with no gaps", () => {
    const org = orgs.get("solo");
    const process = processes.get("milestone");
    if (!org || !process) throw new Error("data");
    const plan = draftPlan(
      {
        size: "solo",
        devMonths: 18,
        liveMonths: 0,
        start: "2027-01",
        salary: 3_000_000,
        budget: 70_000_000,
      },
      { id: "d", name: { ko: "초안" }, fundingName: "자금", org, process, rolesById },
    );
    expect(plan.roleRates).toEqual([{ role: "producer", monthly: 3_000_000 }]);
    expect(plan.funding).toEqual([{ name: "자금", amount: 70_000_000, month: "2027-01" }]);
    const result = computePlan(plan, org, process, rolesById);
    expect(result.months).toHaveLength(18);
    expect(result.totals.staff).toBe(54_000_000);
    expect(result.issues).toEqual([]);
  });

  it("rates every staff role of a bigger chart, and leaves optional positions out", () => {
    const org = orgs.get("indie");
    if (!org) throw new Error("indie");
    const roles = staffRoles(org, rolesById);
    expect(roles.length).toBeGreaterThan(3);
    for (const role of roles) expect(rolesById.get(role)?.isGroup ?? false).toBe(false);
  });

  it("leaves money out when no salary or budget is given", () => {
    const org = orgs.get("indie");
    const process = processes.get("scrum");
    if (!org || !process) throw new Error("data");
    const plan = draftPlan(
      { size: "indie", devMonths: 12, liveMonths: 0, start: "2027-01" },
      { id: "d", name: { ko: "d" }, fundingName: "f", org, process, rolesById },
    );
    expect(plan.roleRates).toBeUndefined();
    expect(plan.funding).toBeUndefined();
  });
});

describe("readAiDraft", () => {
  const ids = { orgIds: ["solo", "indie", "my-team"], processIds: ["milestone", "scrum"] };

  it("keeps answers that fit", () => {
    expect(
      readAiDraft(
        {
          size: "solo",
          org: "my-team",
          process: "scrum",
          devMonths: 18.4,
          liveMonths: 3,
          start: "2027-04",
          salary: 3_000_000,
          budget: 30_000_000,
          note: "혼자 만드는 타이쿤",
        },
        ids,
      ),
    ).toEqual({
      answers: {
        size: "solo",
        org: "my-team",
        process: "scrum",
        devMonths: 18,
        liveMonths: 3,
        start: "2027-04",
        salary: 3_000_000,
        budget: 30_000_000,
      },
      note: "혼자 만드는 타이쿤",
    });
  });

  it("falls back to the size's defaults and drops what does not fit", () => {
    const { answers, note } = readAiDraft(
      {
        size: "solo",
        org: "ghost",
        process: 3,
        devMonths: -5,
        start: "2027-13",
        salary: 0,
        budget: "lots",
      },
      ids,
    );
    expect(answers).toEqual({
      size: "solo",
      org: "solo",
      process: "milestone",
      devMonths: 0,
      liveMonths: 0,
    });
    expect(note).toBe("");
    expect(readAiDraft(null, ids).answers.size).toBe("indie");
  });
});
