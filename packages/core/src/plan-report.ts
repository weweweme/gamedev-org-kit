import type { Org, Plan, Process } from "@gamedev-org-kit/schema";
import type { PlanPhase, PlanResult } from "./plan";
import { stripPeople } from "./share";

/**
 * Sharing and exporting a plan: a bundle for share links, and CSV / Markdown for spreadsheets
 * and application forms. Labels come from the caller, so the output follows the UI language.
 */

/** A plan shared with the chart and process it needs, when those are the sender's own. */
export interface PlanBundle {
  plan: Plan;
  org?: Org;
  process?: Process;
}

/** The plan's schedule only: rates, contracts, fixed costs, and funding removed. */
export function stripPlanCosts(plan: Plan): Plan {
  const {
    roleRates: _roleRates,
    nodeRates: _nodeRates,
    contracts: _contracts,
    fixedCosts: _fixedCosts,
    funding: _funding,
    progress,
    ...schedule
  } = plan;
  // Finish dates and work items are schedule; actual spending is money and goes with the costs.
  const { spending: _spending, ...kept } = progress ?? {};
  return kept.phases?.length || kept.tasks?.length ? { ...schedule, progress: kept } : schedule;
}

export const planHasCosts = (plan: Plan) =>
  Boolean(
    plan.roleRates?.length ||
      plan.nodeRates?.length ||
      plan.contracts?.length ||
      plan.fixedCosts?.length ||
      plan.funding?.length ||
      plan.progress?.spending?.length,
  );

/** Bundle for a share link. Own charts travel without people; costs only when asked. */
export function bundlePlan(
  plan: Plan,
  { org, process, includeCosts }: { org?: Org; process?: Process; includeCosts: boolean },
): PlanBundle {
  return {
    plan: includeCosts ? plan : stripPlanCosts(plan),
    ...(org ? { org: stripPeople(org) } : {}),
    ...(process ? { process } : {}),
  };
}

export interface PlanLabels {
  phase: (id: string) => string;
  node: (id: string) => string;
  money: (amount: number) => string;
  month: (month: string) => string;
  /** A length in months, e.g. "18개월". */
  months: (count: number) => string;
  /** A phase's length as entered, e.g. "4개월", "6주", "2주 × 10회". */
  phaseLength: (phase: PlanPhase) => string;
  /** Column and heading texts. */
  text: {
    month: string;
    phase: string;
    people: string;
    staff: string;
    contracts: string;
    fixed: string;
    spend: string;
    income: string;
    balance: string;
    summary: string;
    period: string;
    total: string;
    monthly: string;
    funding: string;
    fundsLeft: string;
    runsOut: string;
    phases: string;
    cost: string;
    share: string;
    hiring: string;
    position: string;
    starts: string;
    optional: string;
    orgAndProcess: string;
  };
}

const csvCell = (value: string | number) => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** One row per month. Amounts stay plain numbers so spreadsheets can sum them. */
export function planToCsv(result: PlanResult, labels: PlanLabels): string {
  const { text } = labels;
  const header = [
    text.month,
    text.phase,
    text.people,
    text.staff,
    text.contracts,
    text.fixed,
    text.spend,
    text.income,
    text.balance,
  ];
  const rows = result.months.map((row) => [
    row.month,
    row.phaseId ? labels.phase(row.phaseId) : "",
    row.people,
    row.staff,
    row.contracts,
    row.fixed,
    row.spend,
    row.income,
    row.balance,
  ]);
  return [header, ...rows].map((cells) => cells.map(csvCell).join(",")).join("\n");
}

const mdCell = (value: string | number) => String(value).replace(/\|/g, "\\|");
const mdTable = (head: string[], rows: (string | number)[][], right: number[] = []) =>
  [
    `| ${head.map(mdCell).join(" | ")} |`,
    `|${head.map((_, i) => (right.includes(i) ? "---:" : "---")).join("|")}|`,
    ...rows.map((row) => `| ${row.map(mdCell).join(" | ")} |`),
  ].join("\n");

/** A summary to paste into a plan document or a grant application. */
export function planToMarkdown(
  plan: Plan,
  result: PlanResult,
  labels: PlanLabels & { title: string; orgName: string; processName: string },
): string {
  const { text, money, month, months } = labels;
  const total = result.totals.spend || 1;
  const last = result.months.at(-1);
  const lines: string[] = [`# ${labels.title}`, ""];

  lines.push(`## ${text.summary}`, "");
  lines.push(`- ${text.orgAndProcess}: ${labels.orgName} / ${labels.processName}`);
  if (result.end)
    lines.push(
      `- ${text.period}: ${month(result.start)} – ${month(result.end)} (${months(result.months.length)})`,
    );
  lines.push(
    `- ${text.total}: ${money(result.totals.spend)} (${text.staff} ${money(result.totals.staff)}, ${text.contracts} ${money(result.totals.contracts)}, ${text.fixed} ${money(result.totals.fixed)})`,
  );
  lines.push(`- ${text.monthly}: ${money(result.monthlyAverage)}`);
  if (plan.funding?.length) {
    lines.push(
      `- ${text.funding}: ${plan.funding.map((f) => `${f.name} ${money(f.amount)} (${month(f.month)})`).join(", ")}`,
    );
  }
  if (result.runsOut) lines.push(`- ${text.runsOut}: ${month(result.runsOut)}`);
  else if (last) lines.push(`- ${text.fundsLeft}: ${money(last.balance)}`);
  lines.push("");

  lines.push(`## ${text.phases}`, "");
  lines.push(
    mdTable(
      [text.phase, text.period, text.cost, text.share],
      result.phases
        .filter((p) => p.days > 0)
        .map((p) => [
          labels.phase(p.phaseId),
          `${month(p.start)} – ${month(p.end ?? p.start)} (${labels.phaseLength(p)})`,
          money(p.cost),
          `${Math.round((p.cost / total) * 100)}%`,
        ]),
      [2, 3],
    ),
    "",
  );

  lines.push(`## ${text.hiring}`, "");
  lines.push(
    mdTable(
      [text.position, text.starts, text.people, text.cost],
      result.staff
        .filter((s) => s.joins || s.cost)
        .sort((a, b) => (a.joins ?? "9999").localeCompare(b.joins ?? "9999"))
        .map((s) => [
          s.optional ? `${labels.node(s.nodeId)} (${text.optional})` : labels.node(s.nodeId),
          s.joins ? month(s.joins) : "–",
          s.people,
          money(s.cost),
        ]),
      [2, 3],
    ),
    "",
  );
  return lines.join("\n");
}
