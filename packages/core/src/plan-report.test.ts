import type { Org, Plan, Process } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { computePlan } from "./plan";
import {
  bundlePlan,
  type PlanLabels,
  planHasCosts,
  planToCsv,
  planToMarkdown,
  stripPlanCosts,
} from "./plan-report";
import { decodeShare, encodeShareData } from "./share";

const org: Org = {
  schemaVersion: 1,
  id: "o",
  name: { ko: "o" },
  nodes: [
    {
      id: "me",
      role: "producer",
      level: "simple",
      headcount: 1,
      people: [{ name: "Kim" }],
      children: [{ id: "art", role: "illustrator", level: "detailed", optional: true }],
    },
  ],
};
const process: Process = {
  schemaVersion: 1,
  id: "q",
  name: { ko: "q" },
  summary: { ko: "q" },
  style: "sequential",
  phases: [
    {
      id: "make",
      name: { ko: "make" },
      goal: { ko: "g" },
      roles: [{ role: "producer", involvement: "lead" }],
    },
    {
      id: "ship",
      name: { ko: "ship" },
      goal: { ko: "g" },
      roles: [{ role: "producer", involvement: "lead" }],
    },
  ],
};
const plan: Plan = {
  schemaVersion: 1,
  id: "p",
  name: { ko: "p" },
  org: "o",
  process: "q",
  start: "2027-01",
  phases: [
    { phase: "make", months: 2 },
    { phase: "ship", months: 1 },
  ],
  roleRates: [{ role: "producer", monthly: 100 }],
  contracts: [{ node: "art", phase: "ship", amount: 50, note: 'key "art", v2' }],
  fixedCosts: [{ name: "tools", monthly: 10 }],
  funding: [{ name: "seed", amount: 400, month: "2027-01" }],
};
const roles = new Map([
  [
    "producer",
    {
      schemaVersion: 1 as const,
      id: "producer",
      name: { ko: "PD" },
      discipline: "leadership" as const,
      summary: { ko: "" },
    },
  ],
  [
    "illustrator",
    {
      schemaVersion: 1 as const,
      id: "illustrator",
      name: { ko: "Art" },
      discipline: "art" as const,
      summary: { ko: "" },
    },
  ],
]);
const result = computePlan(plan, org, process, roles);

const labels: PlanLabels = {
  phase: (id) => `Phase ${id}`,
  node: (id) => (id === "me" ? "Solo, dev" : "Artist"),
  money: (n) => `$${n}`,
  month: (m) => m.replace("-", "."),
  months: (n) => `${n} mo`,
  phaseLength: (p) =>
    p.cycles
      ? `${p.cycles.weeks}w x ${p.cycles.count}`
      : p.weeks
        ? `${p.weeks} wk`
        : `${p.months} mo`,
  text: {
    month: "Month",
    phase: "Phase",
    people: "People",
    staff: "Salaries",
    contracts: "Contracts",
    fixed: "Fixed",
    spend: "Spend",
    income: "In",
    balance: "Left",
    summary: "Summary",
    period: "Period",
    total: "Total",
    monthly: "Monthly",
    funding: "Funding",
    fundsLeft: "Left at end",
    runsOut: "Runs out",
    phases: "Phases",
    cost: "Cost",
    share: "Share",
    hiring: "Hiring",
    position: "Position",
    starts: "Starts",
    optional: "optional",
    orgAndProcess: "Org / process",
  },
};

describe("plan sharing", () => {
  it("strips costs unless asked, and people from a bundled chart", async () => {
    expect(planHasCosts(plan)).toBe(true);
    const schedule = stripPlanCosts(plan);
    expect(planHasCosts(schedule)).toBe(false);
    expect(schedule.phases).toEqual(plan.phases);

    const bundle = bundlePlan(plan, { org, process, includeCosts: false });
    expect(bundle.plan).toEqual(schedule);
    expect(JSON.stringify(bundle.org)).not.toContain("Kim");
    expect(bundlePlan(plan, { includeCosts: true })).toEqual({ plan });

    expect(await decodeShare(await encodeShareData(bundle))).toEqual(bundle);
  });
});

describe("plan exports", () => {
  it("writes one CSV row per month with plain numbers", () => {
    const csv = planToCsv(result, labels).split("\n");
    expect(csv[0]).toBe("Month,Phase,People,Salaries,Contracts,Fixed,Spend,In,Left");
    expect(csv[1]).toBe("2027-01,Phase make,1,100,0,10,110,400,290");
    expect(csv[3]).toBe("2027-03,Phase ship,1,100,50,10,160,0,20");
    expect(csv).toHaveLength(4);
  });

  it("quotes CSV cells with commas or quotes", () => {
    const csv = planToCsv(result, { ...labels, phase: () => 'a, "b"' });
    expect(csv.split("\n")[1]).toContain('"a, ""b"""');
  });

  it("writes a markdown summary with phase and hiring tables", () => {
    const md = planToMarkdown(plan, result, {
      ...labels,
      title: "My plan",
      orgName: "Solo",
      processName: "Simple",
    });
    expect(md).toContain("# My plan");
    expect(md).toContain("- Period: 2027.01 – 2027.03 (3 mo)");
    expect(md).toContain("- Total: $380 (Salaries $300, Contracts $50, Fixed $30)");
    expect(md).toContain("- Funding: seed $400 (2027.01)");
    expect(md).toContain("- Left at end: $20");
    expect(md).toContain("| Phase make | 2027.01 – 2027.02 (2 mo) | $220 | 58% |");
    expect(md).toContain("| Solo, dev | 2027.01 | 1 | $300 |");
    expect(md).toContain("| Artist (optional) | 2027.03 | 1 | $50 |");
  });
});
