import type { Org, OrgNode, Plan, Process, Role } from "@gamedev-org-kit/schema";
import { fitProcessToOrg } from "./process-fit";

/**
 * A project plan's money over time: who is paid when, what contracts cost, and how long the
 * funds last. Phases run one after another in process order, for the months the plan gives them.
 *
 * - Staff (required nodes) join at the start of the first phase that needs one of their roles,
 *   and are paid every month after that, since people are not let go between phases.
 *   A staff node no phase needs is on the team from the first month.
 * - Optional nodes (contractors, later hires) are paid their monthly rate only in the phases that
 *   need them, plus any fixed-price contracts, spread evenly over the contract's phase.
 * - Fixed costs run every month. Funding arrives at the start of its month.
 */

export const DEFAULT_CURRENCY = "KRW";

/** "YYYY-MM" to a month count, and back. */
export function monthIndex(month: string): number {
  const [year, m] = month.split("-").map(Number);
  return (year ?? 0) * 12 + (m ?? 1) - 1;
}

export function monthLabel(index: number): string {
  const year = Math.floor(index / 12);
  return `${year}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function addMonths(month: string, count: number): string {
  return monthLabel(monthIndex(month) + count);
}

export interface PlanPhase {
  phaseId: string;
  /** First month of the phase. */
  start: string;
  months: number;
  /** Everything spent in this phase's months. */
  cost: number;
}

export interface PlanStaff {
  nodeId: string;
  roleId: string;
  label: OrgNode["label"];
  optional: boolean;
  /** People on the node (headcount, or 1 when not set). */
  people: number;
  /** Monthly cost per person, or undefined when no rate is set. */
  rate: number | undefined;
  /** Month the node starts being paid (staff), or undefined when it never is. */
  joins: string | undefined;
  /** Phases (with time) that need one of this node's roles. */
  phases: string[];
  /** Total paid to this node over the plan: salary months plus contracts. */
  cost: number;
}

export interface PlanMonthRow {
  month: string;
  /** Phase running this month, or undefined after the last phase. */
  phaseId: string | undefined;
  /** People working this month: staff, and optional nodes in the phases that need them. */
  people: number;
  staff: number;
  contracts: number;
  fixed: number;
  spend: number;
  income: number;
  /** Money left at the end of the month. */
  balance: number;
}

export type PlanIssue =
  | { kind: "no-duration"; phase: string }
  | { kind: "unknown-phase"; phase: string }
  | { kind: "unknown-node"; node: string }
  | { kind: "unknown-role"; role: string }
  | { kind: "no-rate"; node: string }
  | { kind: "contract-in-empty-phase"; node: string; phase: string }
  | { kind: "funding-after-end"; name: string; month: string };

export interface PlanResult {
  currency: string;
  start: string;
  /** Last month of the plan, or undefined when no phase has any months. */
  end: string | undefined;
  phases: PlanPhase[];
  staff: PlanStaff[];
  months: PlanMonthRow[];
  totals: { spend: number; staff: number; contracts: number; fixed: number; income: number };
  /** Average spend per month over the plan. */
  monthlyAverage: number;
  /** First month that ends below zero, or undefined when the money lasts. */
  runsOut: string | undefined;
  /**
   * When the money lasts: whole months more it would cover at the last month's recurring spend
   * (salaries and fixed costs; one-off contracts left out).
   */
  monthsLeftAfterEnd: number | undefined;
  issues: PlanIssue[];
}

interface FlatNode {
  node: OrgNode;
  isGroup: boolean;
}

function flatten(org: Org, rolesById: ReadonlyMap<string, Role>): FlatNode[] {
  const out: FlatNode[] = [];
  const walk = (nodes: OrgNode[]) => {
    for (const node of nodes) {
      out.push({ node, isGroup: rolesById.get(node.role)?.isGroup ?? false });
      walk(node.children ?? []);
    }
  };
  walk(org.nodes);
  return out;
}

/** Splits an amount into `parts` whole numbers that add up to it (remainder in the last part). */
function spread(amount: number, parts: number): number[] {
  const base = Math.floor(amount / parts);
  return Array.from({ length: parts }, (_, i) =>
    i === parts - 1 ? amount - base * (parts - 1) : base,
  );
}

export function computePlan(
  plan: Plan,
  org: Org,
  process: Process,
  rolesById: ReadonlyMap<string, Role>,
): PlanResult {
  const issues: PlanIssue[] = [];
  const startIndex = monthIndex(plan.start);

  // Phase blocks in process order.
  const processPhaseIds = new Set(process.phases.map((phase) => phase.id));
  const monthsOf = new Map<string, number>();
  for (const entry of plan.phases) {
    if (!processPhaseIds.has(entry.phase))
      issues.push({ kind: "unknown-phase", phase: entry.phase });
    else monthsOf.set(entry.phase, entry.months);
  }
  let offset = 0;
  const blocks = process.phases.map((phase) => {
    const months = monthsOf.get(phase.id) ?? 0;
    if (!monthsOf.has(phase.id)) issues.push({ kind: "no-duration", phase: phase.id });
    const block = { phaseId: phase.id, offset, months };
    offset += months;
    return block;
  });
  const totalMonths = offset;
  const blockOf = new Map(blocks.map((block) => [block.phaseId, block]));
  const phaseAt = (month: number) =>
    blocks.find((block) => month >= block.offset && month < block.offset + block.months)?.phaseId;

  // Which phases (with time) need each node.
  const fit = fitProcessToOrg(process, org, rolesById);
  const phasesOfNode = new Map<string, string[]>();
  for (const slice of fit.phases) {
    if (!(blockOf.get(slice.phaseId)?.months ?? 0)) continue;
    const seen = new Set<string>();
    for (const role of slice.roles) {
      for (const holder of role.holders) {
        if (seen.has(holder.nodeId)) continue;
        seen.add(holder.nodeId);
        phasesOfNode.set(holder.nodeId, [
          ...(phasesOfNode.get(holder.nodeId) ?? []),
          slice.phaseId,
        ]);
      }
    }
  }

  // Rates: a node rate beats its role's rate.
  const flat = flatten(org, rolesById);
  const nodeIds = new Set(flat.map((f) => f.node.id));
  const roleRate = new Map<string, number>();
  for (const rate of plan.roleRates ?? []) {
    if (!rolesById.has(rate.role)) issues.push({ kind: "unknown-role", role: rate.role });
    roleRate.set(rate.role, rate.monthly);
  }
  const nodeRate = new Map<string, number>();
  for (const rate of plan.nodeRates ?? []) {
    if (!nodeIds.has(rate.node)) issues.push({ kind: "unknown-node", node: rate.node });
    nodeRate.set(rate.node, rate.monthly);
  }

  const months: PlanMonthRow[] = Array.from({ length: totalMonths }, (_, i) => ({
    month: monthLabel(startIndex + i),
    phaseId: phaseAt(i),
    people: 0,
    staff: 0,
    contracts: 0,
    fixed: 0,
    spend: 0,
    income: 0,
    balance: 0,
  }));

  // People on monthly rates.
  const staff: PlanStaff[] = [];
  for (const { node, isGroup } of flat) {
    // Team boxes hold no one themselves unless the chart gives them a headcount.
    if (isGroup && node.headcount === undefined) continue;
    const optional = node.optional ?? false;
    const people = node.headcount ?? 1;
    const rate = nodeRate.get(node.id) ?? roleRate.get(node.role);
    const phases = phasesOfNode.get(node.id) ?? [];
    let paidMonths: number[] = [];
    if (optional) {
      for (const phaseId of phases) {
        const block = blockOf.get(phaseId);
        if (block)
          paidMonths.push(...Array.from({ length: block.months }, (_, i) => block.offset + i));
      }
    } else {
      const first = Math.min(...phases.map((id) => blockOf.get(id)?.offset ?? 0), totalMonths);
      paidMonths = Array.from(
        { length: totalMonths - (phases.length ? first : 0) },
        (_, i) => (phases.length ? first : 0) + i,
      );
    }
    if (rate === undefined && !optional && paidMonths.length)
      issues.push({ kind: "no-rate", node: node.id });
    let cost = 0;
    for (const m of paidMonths) {
      const row = months[m];
      if (!row) continue;
      row.people += people;
      if (rate !== undefined) {
        row.staff += rate * people;
        cost += rate * people;
      }
    }
    staff.push({
      nodeId: node.id,
      roleId: node.role,
      label: node.label,
      optional,
      people,
      rate,
      joins: paidMonths.length ? monthLabel(startIndex + Math.min(...paidMonths)) : undefined,
      phases,
      cost,
    });
  }

  // Fixed-price contracts.
  const staffOf = new Map(staff.map((s) => [s.nodeId, s]));
  for (const contract of plan.contracts ?? []) {
    if (!nodeIds.has(contract.node)) issues.push({ kind: "unknown-node", node: contract.node });
    const block = blockOf.get(contract.phase);
    if (!block) {
      issues.push({ kind: "unknown-phase", phase: contract.phase });
      continue;
    }
    if (block.months === 0) {
      issues.push({ kind: "contract-in-empty-phase", node: contract.node, phase: contract.phase });
      continue;
    }
    spread(contract.amount, block.months).forEach((part, i) => {
      const row = months[block.offset + i];
      if (row) row.contracts += part;
    });
    const owner = staffOf.get(contract.node);
    if (owner) owner.cost += contract.amount;
  }

  // Fixed costs, funding, and the running balance.
  const fixedMonthly = (plan.fixedCosts ?? []).reduce((sum, cost) => sum + cost.monthly, 0);
  let carried = 0;
  for (const funding of plan.funding ?? []) {
    const at = monthIndex(funding.month) - startIndex;
    if (at < 0 || totalMonths === 0) carried += funding.amount;
    else if (at >= totalMonths)
      issues.push({ kind: "funding-after-end", name: funding.name, month: funding.month });
    else {
      const row = months[at];
      if (row) row.income += funding.amount;
    }
  }
  if (months[0]) months[0].income += carried;

  let balance = 0;
  let runsOut: string | undefined;
  for (const row of months) {
    row.fixed = fixedMonthly;
    row.spend = row.staff + row.contracts + row.fixed;
    balance += row.income - row.spend;
    row.balance = balance;
    if (balance < 0 && !runsOut) runsOut = row.month;
  }

  const sum = (key: "spend" | "staff" | "contracts" | "fixed" | "income") =>
    months.reduce((total, row) => total + row[key], 0);
  const totals = {
    spend: sum("spend"),
    staff: sum("staff"),
    contracts: sum("contracts"),
    fixed: sum("fixed"),
    income: totalMonths ? sum("income") : carried,
  };
  const last = months.at(-1);
  const recurring = last ? last.staff + last.fixed : 0;

  return {
    currency: plan.currency ?? DEFAULT_CURRENCY,
    start: plan.start,
    end: totalMonths ? monthLabel(startIndex + totalMonths - 1) : undefined,
    phases: blocks.map((block) => ({
      phaseId: block.phaseId,
      start: monthLabel(startIndex + block.offset),
      months: block.months,
      cost: months
        .slice(block.offset, block.offset + block.months)
        .reduce((total, row) => total + row.spend, 0),
    })),
    staff,
    months,
    totals,
    monthlyAverage: totalMonths ? Math.round(totals.spend / totalMonths) : 0,
    runsOut,
    monthsLeftAfterEnd:
      runsOut || !totalMonths
        ? undefined
        : recurring > 0
          ? Math.floor(balance / recurring)
          : undefined,
    issues,
  };
}

/** A new plan for an org and a process: every phase listed with no months yet. */
export function createPlan({
  id,
  name,
  org,
  process,
  start,
}: {
  id: string;
  name: Plan["name"];
  org: Org;
  process: Process;
  start: string;
}): Plan {
  return {
    schemaVersion: 1,
    id,
    name,
    org: org.id,
    process: process.id,
    currency: DEFAULT_CURRENCY,
    start,
    phases: process.phases.map((phase) => ({ phase: phase.id, months: 0 })),
  };
}
