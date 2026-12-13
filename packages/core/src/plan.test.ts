import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Org, Plan, Process, Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { addMonths, computePlan, createPlan, monthIndex, monthLabel } from "./plan";
import { parsePlanYaml, serializePlan } from "./plan-file";

const readdirRoles = (dataDir: string): Role[] =>
  readdirSync(join(dataDir, "roles"))
    .filter((file) => file.endsWith(".yaml"))
    .map((file) => parseYaml(readFileSync(join(dataDir, "roles", file), "utf8")) as Role);

const role = (id: string, extra: Partial<Role> = {}): Role => ({
  schemaVersion: 1,
  id,
  name: { ko: id },
  discipline: "art",
  summary: { ko: id },
  ...extra,
});

const rolesById = new Map(
  [
    role("design-team", { isGroup: true, discipline: "design" }),
    role("system-designer", { memberOf: "design-team", discipline: "design" }),
    role("producer", { discipline: "leadership" }),
    role("programmer", { discipline: "programming" }),
    role("composer", { discipline: "audio" }),
    role("qa-tester", { discipline: "qa" }),
    role("accountant", { discipline: "corporate" }),
  ].map((r) => [r.id, r]),
);

// pd (1) leads everything; designers (2) from pre-production; programmer joins in production;
// a contract composer and an optional QA on a monthly rate; an accountant no phase needs.
const org: Org = {
  schemaVersion: 1,
  id: "studio",
  name: { ko: "studio" },
  nodes: [
    {
      id: "pd",
      role: "producer",
      level: "simple",
      headcount: 1,
      children: [
        {
          id: "design",
          role: "design-team",
          level: "simple",
          children: [{ id: "designers", role: "system-designer", level: "detailed", headcount: 2 }],
        },
        { id: "dev", role: "programmer", level: "simple" },
        { id: "music", role: "composer", level: "detailed", optional: true },
        { id: "qa", role: "qa-tester", level: "detailed", optional: true },
        { id: "acct", role: "accountant", level: "simple" },
      ],
    },
  ],
};

const process: Process = {
  schemaVersion: 1,
  id: "simple",
  name: { ko: "simple" },
  summary: { ko: "simple" },
  style: "sequential",
  phases: [
    {
      id: "pre",
      name: { ko: "pre" },
      goal: { ko: "pre" },
      roles: [
        { role: "producer", involvement: "lead" },
        { role: "system-designer", involvement: "core" },
      ],
    },
    {
      id: "prod",
      name: { ko: "prod" },
      goal: { ko: "prod" },
      roles: [
        { role: "producer", involvement: "lead" },
        { role: "programmer", involvement: "core" },
        { role: "qa-tester", involvement: "support" },
      ],
    },
    {
      id: "launch",
      name: { ko: "launch" },
      goal: { ko: "launch" },
      roles: [
        { role: "producer", involvement: "lead" },
        { role: "composer", involvement: "support" },
      ],
    },
  ],
};

const plan: Plan = {
  schemaVersion: 1,
  id: "p",
  name: { ko: "p" },
  org: "studio",
  process: "simple",
  start: "2027-11",
  phases: [
    { phase: "pre", months: 2 },
    { phase: "prod", months: 3 },
    { phase: "launch", months: 1 },
  ],
  roleRates: [
    { role: "producer", monthly: 500 },
    { role: "system-designer", monthly: 300 },
    { role: "programmer", monthly: 400 },
    { role: "qa-tester", monthly: 100 },
    { role: "accountant", monthly: 50 },
  ],
  nodeRates: [{ node: "pd", monthly: 600 }],
  contracts: [{ node: "music", phase: "launch", amount: 1000 }],
  fixedCosts: [
    { name: "tools", monthly: 10 },
    { name: "rent", monthly: 20 },
  ],
  funding: [
    { name: "seed", amount: 8000, month: "2027-11" },
    { name: "grant", amount: 5000, month: "2028-02" },
  ],
};

const result = computePlan(plan, org, process, rolesById);
const month = (label: string) => result.months.find((row) => row.month === label);
const staffOf = (id: string) => result.staff.find((s) => s.nodeId === id);

describe("months", () => {
  it("converts and adds across years", () => {
    expect(monthLabel(monthIndex("2027-11"))).toBe("2027-11");
    expect(addMonths("2027-11", 3)).toBe("2028-02");
    expect(addMonths("2028-01", -1)).toBe("2027-12");
  });
});

describe("computePlan", () => {
  it("runs the phases one after another from the start month", () => {
    expect(result.phases.map(({ phaseId, start, months }) => [phaseId, start, months])).toEqual([
      ["pre", "2027-11", 2],
      ["prod", "2028-01", 3],
      ["launch", "2028-04", 1],
    ]);
    expect(result.end).toBe("2028-04");
    expect(result.months.map((row) => row.phaseId)).toEqual([
      "pre",
      "pre",
      "prod",
      "prod",
      "prod",
      "launch",
    ]);
  });

  it("pays staff from their first phase on, and a node rate beats the role rate", () => {
    expect(staffOf("pd")).toMatchObject({ rate: 600, joins: "2027-11", cost: 3600 });
    expect(staffOf("designers")).toMatchObject({ people: 2, joins: "2027-11", cost: 2 * 300 * 6 });
    // The programmer joins in production and stays through launch.
    expect(staffOf("dev")).toMatchObject({ joins: "2028-01", phases: ["prod"], cost: 400 * 4 });
    // Nobody needs the accountant in a phase, so they are on the team from the first month.
    expect(staffOf("acct")).toMatchObject({ joins: "2027-11", phases: [], cost: 50 * 6 });
    // The team box holds nobody itself.
    expect(staffOf("design")).toBeUndefined();
  });

  it("pays optional nodes only in their phases, and spreads contracts over the phase", () => {
    expect(staffOf("qa")).toMatchObject({ optional: true, joins: "2028-01", cost: 300 });
    expect(month("2027-12")?.people).toBe(1 + 2 + 1);
    expect(month("2028-01")?.people).toBe(1 + 2 + 1 + 1 + 1);
    expect(month("2028-04")).toMatchObject({ contracts: 1000, people: 1 + 2 + 1 + 1 + 1 });
    expect(staffOf("music")).toMatchObject({ rate: undefined, cost: 1000, joins: "2028-04" });
  });

  it("adds fixed costs every month and keeps a running balance", () => {
    expect(month("2027-11")).toMatchObject({
      staff: 600 + 600 + 50,
      fixed: 30,
      spend: 1280,
      income: 8000,
      balance: 6720,
    });
    expect(month("2028-02")?.income).toBe(5000);
    const total = result.months.reduce((sum, row) => sum + row.spend, 0);
    expect(result.totals.spend).toBe(total);
    expect(result.totals.spend).toBe(
      result.totals.staff + result.totals.contracts + result.totals.fixed,
    );
    expect(result.months.at(-1)?.balance).toBe(13000 - total);
    expect(result.phases.reduce((sum, phase) => sum + phase.cost, 0)).toBe(total);
    expect(result.monthlyAverage).toBe(Math.round(total / 6));
  });

  it("reports when the money runs out, or how long it would last", () => {
    expect(result.runsOut).toBeUndefined();
    const last = result.months.at(-1);
    expect(result.monthsLeftAfterEnd).toBe(
      Math.floor((last?.balance ?? 0) / ((last?.staff ?? 0) + (last?.fixed ?? 0))),
    );

    const poor = computePlan(
      { ...plan, funding: [{ name: "seed", amount: 3000, month: "2027-11" }] },
      org,
      process,
      rolesById,
    );
    expect(poor.runsOut).toBe("2028-01");
    expect(poor.monthsLeftAfterEnd).toBeUndefined();
  });

  it("splits contracts into whole amounts that add up", () => {
    const odd = computePlan(
      { ...plan, contracts: [{ node: "music", phase: "prod", amount: 1000 }] },
      org,
      process,
      rolesById,
    );
    expect(odd.months.slice(2, 5).map((row) => row.contracts)).toEqual([333, 333, 334]);
  });

  it("counts funding dated before the start in the first month", () => {
    const early = computePlan(
      { ...plan, funding: [{ name: "savings", amount: 500, month: "2027-01" }] },
      org,
      process,
      rolesById,
    );
    expect(early.months[0]?.income).toBe(500);
  });

  it("lists what is missing or does not match", () => {
    const messy = computePlan(
      {
        ...plan,
        phases: [
          { phase: "pre", months: 2 },
          { phase: "launch", months: 0 },
          { phase: "ghost", months: 1 },
        ],
        roleRates: [{ role: "nope", monthly: 1 }],
        nodeRates: [{ node: "nobody", monthly: 1 }],
        contracts: [{ node: "music", phase: "launch", amount: 5 }],
        funding: [{ name: "late", amount: 1, month: "2030-01" }],
      },
      org,
      process,
      rolesById,
    );
    expect(messy.issues).toEqual(
      expect.arrayContaining([
        { kind: "unknown-phase", phase: "ghost" },
        { kind: "no-duration", phase: "prod" },
        { kind: "unknown-role", role: "nope" },
        { kind: "unknown-node", node: "nobody" },
        { kind: "no-rate", node: "pd" },
        { kind: "contract-in-empty-phase", node: "music", phase: "launch" },
        { kind: "funding-after-end", name: "late", month: "2030-01" },
      ]),
    );
    expect(messy.end).toBe("2027-12");
  });

  it("handles a plan with no months yet", () => {
    const empty = computePlan(
      createPlan({ id: "e", name: { ko: "e" }, org, process, start: "2027-01" }),
      org,
      process,
      rolesById,
    );
    expect(empty).toMatchObject({
      end: undefined,
      months: [],
      runsOut: undefined,
      monthlyAverage: 0,
    });
    expect(empty.issues).toEqual([]);
  });
});

describe("weeks, cycles, and concurrent phases", () => {
  const weekly = computePlan(
    {
      ...plan,
      phases: [
        { phase: "pre", weeks: 6 },
        { phase: "prod", cycles: 6, cycleWeeks: 2 },
        { phase: "launch", months: 1 },
      ],
    },
    org,
    process,
    rolesById,
  );
  const phase = (id: string) => weekly.phases.find((p) => p.phaseId === id);

  it("lays weeks and cycles on the calendar, one after another", () => {
    // 2027-11-01 + 42 days = 2027-12-13; + 84 days = 2028-03-06; + 1 month = 2028-04-06.
    expect(phase("pre")).toMatchObject({
      startDate: "2027-11-01",
      endDate: "2027-12-12",
      days: 42,
    });
    expect(phase("prod")).toMatchObject({
      startDate: "2027-12-13",
      endDate: "2028-03-05",
      start: "2027-12",
      end: "2028-03",
      cycles: { count: 6, weeks: 2 },
      days: 84,
    });
    expect(phase("launch")).toMatchObject({ startDate: "2028-03-06", endDate: "2028-04-05" });
    expect(weekly.end).toBe("2028-04");
    expect(weekly.months).toHaveLength(6);
  });

  it("names each month after the phase covering most of it", () => {
    expect(weekly.months.map((row) => row.phaseId)).toEqual([
      "pre",
      "prod",
      "prod",
      "prod",
      "launch",
      "launch",
    ]);
  });

  it("pays staff whole months from the month they join, optional nodes for the part covered", () => {
    // The programmer joins mid-December and is paid from December on.
    expect(weekly.staff.find((s) => s.nodeId === "dev")?.joins).toBe("2027-12");
    // QA works 12/13 to 3/5: 19 of 31 days in December, all of Jan and Feb, 5 of 31 in March.
    const qaCost = weekly.staff.find((s) => s.nodeId === "qa")?.cost;
    expect(qaCost).toBe(Math.round(100 * (19 / 31)) + 100 + 100 + Math.round(100 * (5 / 31)));
  });

  it("keeps money consistent: phases add up to the total", () => {
    expect(weekly.phases.reduce((sum, p) => sum + p.cost, 0)).toBe(weekly.totals.spend);
    expect(weekly.totals.spend).toBe(
      weekly.totals.staff + weekly.totals.contracts + weekly.totals.fixed,
    );
  });

  it("spreads a contract over a part-month phase by how much of each month it covers", () => {
    const withContract = computePlan(
      {
        ...plan,
        phases: [
          { phase: "pre", weeks: 6 },
          { phase: "prod", months: 1 },
          { phase: "launch", months: 1 },
        ],
        contracts: [{ node: "music", phase: "pre", amount: 1000 }],
      },
      org,
      process,
      rolesById,
    );
    // November in full, December for 12 of 31 days.
    const [nov, dec] = withContract.months.map((row) => row.contracts);
    expect((nov ?? 0) + (dec ?? 0)).toBe(1000);
    expect(nov).toBe(Math.round(1000 / (1 + 12 / 31)));
  });

  it("adds a month from a late day without spilling into the month after", () => {
    const late = computePlan(
      {
        ...plan,
        start: "2027-01",
        phases: [
          { phase: "pre", weeks: 4 },
          { phase: "prod", months: 1 },
          { phase: "launch", months: 0 },
        ],
      },
      org,
      process,
      rolesById,
    );
    // 2027-01-01 + 4 weeks = 01-29; one month later is clamped to 02-28, not March 1.
    expect(late.phases.find((p) => p.phaseId === "prod")).toMatchObject({
      startDate: "2027-01-29",
      endDate: "2027-02-27",
    });
    expect(late.end).toBe("2027-02");
  });

  it("runs the phases of a concurrent process side by side", () => {
    const side = computePlan(
      {
        ...plan,
        phases: [
          { phase: "pre", months: 6 },
          { phase: "prod", months: 6 },
          { phase: "launch", months: 6 },
        ],
      },
      org,
      { ...process, concurrent: true },
      rolesById,
    );
    expect(side.concurrent).toBe(true);
    expect(side.phases.map((p) => p.start)).toEqual(["2027-11", "2027-11", "2027-11"]);
    expect(side.end).toBe("2028-04");
    // Everyone a phase needs is on from the first month.
    expect(side.staff.find((s) => s.nodeId === "dev")?.joins).toBe("2027-11");
    expect(side.phases.reduce((sum, p) => sum + p.cost, 0)).toBe(side.totals.spend);
  });
});

describe("solo developer plan", () => {
  it("counts the solo dev once, with contractors only in their phases", () => {
    const dataDir = join(import.meta.dirname, "..", "..", "..", "data");
    const read = (path: string) => parseYaml(readFileSync(join(dataDir, path), "utf8"));
    const solo = read("orgs/solo.yaml") as Org;
    const milestone = read("processes/milestone.yaml") as Process;
    const example = parsePlanYaml(
      readFileSync(
        join(import.meta.dirname, "..", "..", "schema", "examples", "plan.solo-tycoon.yaml"),
        "utf8",
      ),
    );
    if (!example.ok) throw new Error("example plan should parse");
    const allRoles = new Map(readdirRoles(dataDir).map((r) => [r.id, r] as const));
    const out = computePlan(example.plan, solo, milestone, allRoles);
    expect(out.end).toBe("2028-06");
    expect(out.staff.find((s) => s.nodeId === "solo-dev")).toMatchObject({
      people: 1,
      joins: "2027-01",
      cost: 3_000_000 * 18,
    });
    expect(out.months.every((row) => row.staff === 3_000_000)).toBe(true);
    expect(out.totals.contracts).toBe(5_000_000);
    expect(out.issues.filter((issue) => issue.kind !== "no-duration")).toEqual([]);
  });
});

describe("plan files", () => {
  it("round-trips through YAML with the schema comment", () => {
    const text = serializePlan(plan);
    expect(text.startsWith("# yaml-language-server: $schema=")).toBe(true);
    const back = parsePlanYaml(text);
    expect(back).toEqual({ ok: true, plan });
  });

  it("rejects bad months and negative amounts", () => {
    const bad = parsePlanYaml(
      serializePlan({ ...plan, start: "2027-13", fixedCosts: [{ name: "x", monthly: -1 }] }),
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok)
      expect(bad.schemaIssues.map((issue) => issue.path)).toEqual(
        expect.arrayContaining(["/start", "/fixedCosts/0/monthly"]),
      );
  });
});
