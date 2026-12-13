import type { Org, OrgNode, Plan, Process, Role } from "@gamedev-org-kit/schema";
import { fitProcessToOrg } from "./process-fit";

/**
 * A project plan's money over time: who is paid when, what contracts cost, and how long the
 * funds last. Phases run one after another in process order (side by side when the process is
 * concurrent), each for whole months, weeks, or a number of fixed-length cycles. Money is counted
 * per calendar month; a phase that covers part of a month counts for that part.
 *
 * - Staff (required nodes) join at the start of the first phase that needs one of their roles,
 *   and are paid every month after that, since people are not let go between phases.
 *   A staff node no phase needs is on the team from the first month.
 * - Optional nodes (contractors, later hires) are paid their monthly rate for the part of each
 *   month their phases cover, plus fixed-price contracts spread over the contract's phase.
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
  /** Month the phase starts in (also for a phase with no time). */
  start: string;
  /** Month the phase ends in, or undefined when it takes no time. */
  end: string | undefined;
  /** First and last day, "YYYY-MM-DD", or undefined when it takes no time. */
  startDate: string;
  endDate: string | undefined;
  /** Length in months (fractional for weeks and cycles) and in days. */
  months: number;
  days: number;
  /** Position on the plan's month axis: months from the plan start (fractional). */
  from: number;
  to: number;
  /** How the length was entered: whole months, weeks, or cycles. */
  unit: "months" | "weeks" | "cycles";
  /** Whole weeks, when entered as weeks. */
  weeks: number | undefined;
  /** Set when the phase was planned as cycles (sprints, milestones, updates). */
  cycles: { count: number; weeks: number } | undefined;
  /** Spend attributed to this phase (a shared month is split by how much each phase covers). */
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
  /**
   * Month the node starts: first paid month, or for a contractor paid only per contract, the
   * month its first contract's phase starts. Undefined when it never works in the plan.
   */
  joins: string | undefined;
  /** Phases (with time) that need one of this node's roles. */
  phases: string[];
  /** Total paid to this node over the plan: salary months plus contracts. */
  cost: number;
}

export interface PlanMonthRow {
  month: string;
  /** Phase covering most of this month, or undefined when none does. */
  phaseId: string | undefined;
  /** People working this month: staff, and optional nodes whose phases touch the month. */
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
  /** Last month of the plan, or undefined when no phase has any time. */
  end: string | undefined;
  /** True when the phases run side by side (a concurrent process). */
  concurrent: boolean;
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

const DAY = 86_400_000;
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const daysInMonth = (year: number, month0: number) =>
  new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();

/** Days of a plan entry, counted from `from` (calendar months for months). */
function entryDays(entry: Plan["phases"][number], from: Date): number {
  if (entry.months !== undefined) {
    // Same day N months later, clamped to the month's last day (Jan 31 + 1 month = Feb 28/29).
    const year = from.getUTCFullYear();
    const month = from.getUTCMonth() + entry.months;
    const day = Math.min(
      from.getUTCDate(),
      daysInMonth(year + Math.floor(month / 12), ((month % 12) + 12) % 12),
    );
    const end = new Date(Date.UTC(year, month, day));
    return Math.round((end.getTime() - from.getTime()) / DAY);
  }
  if (entry.weeks !== undefined) return entry.weeks * 7;
  return (entry.cycles ?? 0) * (entry.cycleWeeks ?? 0) * 7;
}

/** Months from the plan start to a date, fractional within a month. */
function monthOffset(date: Date, startIndex: number): number {
  const index = date.getUTCFullYear() * 12 + date.getUTCMonth();
  return (
    index -
    startIndex +
    (date.getUTCDate() - 1) / daysInMonth(date.getUTCFullYear(), date.getUTCMonth())
  );
}

/** How much of month row `i` the span [from, to) covers, 0..1. */
const overlap = (from: number, to: number, i: number) =>
  Math.max(0, Math.min(to, i + 1) - Math.max(from, i));

/** Splits a whole amount by weights into whole numbers that add up to it. */
function apportion(amount: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (amount * w) / sum);
  const out = raw.map(Math.floor);
  let left = amount - out.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac || b.i - a.i);
  for (const { i } of order) {
    if (left <= 0) break;
    if (weights[i]) {
      out[i] = (out[i] ?? 0) + 1;
      left--;
    }
  }
  return out;
}

export function computePlan(
  plan: Plan,
  org: Org,
  process: Process,
  rolesById: ReadonlyMap<string, Role>,
): PlanResult {
  const issues: PlanIssue[] = [];
  const startIndex = monthIndex(plan.start);
  const startDate = new Date(Date.UTC(Math.floor(startIndex / 12), startIndex % 12, 1));
  const concurrent = process.concurrent ?? false;

  // Phase blocks: in process order one after another, or side by side for a concurrent process.
  const processPhaseIds = new Set(process.phases.map((phase) => phase.id));
  const entryOf = new Map<string, Plan["phases"][number]>();
  for (const entry of plan.phases) {
    if (!processPhaseIds.has(entry.phase))
      issues.push({ kind: "unknown-phase", phase: entry.phase });
    else entryOf.set(entry.phase, entry);
  }
  let cursor = startDate;
  const blocks = process.phases.map((phase) => {
    const entry = entryOf.get(phase.id);
    if (!entry) issues.push({ kind: "no-duration", phase: phase.id });
    const begin = concurrent ? startDate : cursor;
    const days = entry ? entryDays(entry, begin) : 0;
    const finish = new Date(begin.getTime() + days * DAY);
    if (!concurrent) cursor = finish;
    return {
      phaseId: phase.id,
      begin,
      finish,
      days,
      from: monthOffset(begin, startIndex),
      to: monthOffset(finish, startIndex),
      unit: (entry?.weeks !== undefined
        ? "weeks"
        : entry?.cycles !== undefined
          ? "cycles"
          : "months") as PlanPhase["unit"],
      weeks: entry?.weeks,
      cycles:
        entry?.cycles !== undefined && entry.cycleWeeks !== undefined
          ? { count: entry.cycles, weeks: entry.cycleWeeks }
          : undefined,
    };
  });
  const blockOf = new Map(blocks.map((block) => [block.phaseId, block]));
  const totalMonths = Math.ceil(Math.max(0, ...blocks.map((block) => block.to)) - 1e-9);
  const rows = Array.from({ length: Math.max(0, totalMonths) }, (_, i) => i);

  // Which phases (with time) need each node.
  const fit = fitProcessToOrg(process, org, rolesById);
  const phasesOfNode = new Map<string, string[]>();
  for (const slice of fit.phases) {
    if (!(blockOf.get(slice.phaseId)?.days ?? 0)) continue;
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

  const months: PlanMonthRow[] = rows.map((i) => {
    let best: string | undefined;
    let most = 0;
    for (const block of blocks) {
      const share = overlap(block.from, block.to, i);
      if (share > most + 1e-9) {
        most = share;
        best = block.phaseId;
      }
    }
    return {
      month: monthLabel(startIndex + i),
      phaseId: best,
      people: 0,
      staff: 0,
      contracts: 0,
      fixed: 0,
      spend: 0,
      income: 0,
      balance: 0,
    };
  });

  // People on monthly rates.
  const staff: PlanStaff[] = [];
  for (const { node, isGroup } of flat) {
    // Team boxes hold no one themselves unless the chart gives them a headcount.
    if (isGroup && node.headcount === undefined) continue;
    const optional = node.optional ?? false;
    const people = node.headcount ?? 1;
    const rate = nodeRate.get(node.id) ?? roleRate.get(node.role);
    const phases = phasesOfNode.get(node.id) ?? [];
    // Share of each month this node is paid for.
    const paid = rows.map(() => 0);
    if (optional) {
      const spans = phases
        .map((id) => blockOf.get(id))
        .filter((b): b is NonNullable<typeof b> => Boolean(b))
        .map((b) => [b.from, b.to] as [number, number])
        .sort((a, b) => a[0] - b[0]);
      const merged: [number, number][] = [];
      for (const span of spans) {
        const last = merged.at(-1);
        if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
        else merged.push([...span]);
      }
      for (const i of rows)
        paid[i] = Math.min(
          1,
          merged.reduce((sum, [a, b]) => sum + overlap(a, b, i), 0),
        );
    } else {
      const first = phases.length
        ? Math.floor(Math.min(...phases.map((id) => blockOf.get(id)?.from ?? 0)) + 1e-9)
        : 0;
      for (const i of rows) if (i >= first) paid[i] = 1;
    }
    const paidRows = rows.filter((i) => (paid[i] ?? 0) > 0);
    if (rate === undefined && !optional && paidRows.length)
      issues.push({ kind: "no-rate", node: node.id });
    let cost = 0;
    for (const i of paidRows) {
      const row = months[i];
      if (!row) continue;
      row.people += people;
      if (rate !== undefined) {
        const amount = Math.round(rate * people * (paid[i] ?? 0));
        row.staff += amount;
        cost += amount;
      }
    }
    staff.push({
      nodeId: node.id,
      roleId: node.role,
      label: node.label,
      optional,
      people,
      rate,
      joins: paidRows.length ? monthLabel(startIndex + (paidRows[0] ?? 0)) : undefined,
      phases,
      cost,
    });
  }

  // Fixed-price contracts, spread over the months their phase covers.
  const staffOf = new Map(staff.map((s) => [s.nodeId, s]));
  for (const contract of plan.contracts ?? []) {
    if (!nodeIds.has(contract.node)) issues.push({ kind: "unknown-node", node: contract.node });
    const block = blockOf.get(contract.phase);
    if (!block) {
      issues.push({ kind: "unknown-phase", phase: contract.phase });
      continue;
    }
    if (block.days === 0) {
      issues.push({ kind: "contract-in-empty-phase", node: contract.node, phase: contract.phase });
      continue;
    }
    apportion(
      contract.amount,
      rows.map((i) => overlap(block.from, block.to, i)),
    ).forEach((part, i) => {
      const row = months[i];
      if (row) row.contracts += part;
    });
    const owner = staffOf.get(contract.node);
    if (owner) {
      owner.cost += contract.amount;
      // A contractor paid only per contract starts when their first contract's phase does.
      const begins = monthLabel(startIndex + Math.floor(block.from + 1e-9));
      if (!owner.joins || begins < owner.joins) owner.joins = begins;
    }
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

  // Each month's spend goes to the phases covering it, in proportion.
  const phaseCost = new Map(blocks.map((block) => [block.phaseId, 0]));
  for (const i of rows) {
    const row = months[i];
    if (!row) continue;
    const parts = apportion(
      row.spend,
      blocks.map((block) => overlap(block.from, block.to, i)),
    );
    blocks.forEach((block, b) => {
      phaseCost.set(block.phaseId, (phaseCost.get(block.phaseId) ?? 0) + (parts[b] ?? 0));
    });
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
  const round2 = (n: number) => Math.round(n * 100) / 100;

  return {
    currency: plan.currency ?? DEFAULT_CURRENCY,
    start: plan.start,
    end: totalMonths ? monthLabel(startIndex + totalMonths - 1) : undefined,
    concurrent,
    phases: blocks.map((block) => ({
      phaseId: block.phaseId,
      start: monthLabel(startIndex + Math.floor(block.from + 1e-9)),
      end: block.days ? monthLabel(startIndex + Math.ceil(block.to - 1e-9) - 1) : undefined,
      startDate: isoDay(block.begin),
      endDate: block.days ? isoDay(new Date(block.finish.getTime() - DAY)) : undefined,
      months: round2(block.to - block.from),
      days: block.days,
      from: block.from,
      to: block.to,
      unit: block.unit,
      weeks: block.weeks,
      cycles: block.cycles,
      cost: phaseCost.get(block.phaseId) ?? 0,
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
