import { type PlanIssue, type PlanResult, pickText } from "@gamedev-org-kit/core";
import type { Org, OrgNode, Process, Role } from "@gamedev-org-kit/schema";
import type { ReactNode } from "react";
import { useT } from "../../i18n";
import { formatMoney, formatMoneyShort, formatMonth } from "./money";
import { phaseLengthLabel, phaseSpan } from "./PhaseDurationField";
import { SPEND_PARTS } from "./PlanCharts";
import { nodeName } from "./resolve";

export function Tile({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  tone?: "bad" | "good" | undefined;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div
        className={[
          "mt-1 text-xl font-semibold tabular-nums",
          tone === "bad" ? "text-red-600" : "text-slate-900",
        ].join(" ")}
      >
        {value}
      </div>
      {sub ? <div className="mt-0.5 text-xs text-slate-500">{sub}</div> : null}
    </div>
  );
}

/** Headline numbers: total, monthly average, schedule, and whether the money lasts. */
export function PlanTiles({ result }: { result: PlanResult }) {
  const { t, lang } = useT();
  const short = (n: number) => formatMoneyShort(n, result.currency, lang);
  const months = result.months.length;
  const lastBalance = result.months.at(-1)?.balance ?? 0;
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Tile
        label={t("plan.tiles.total")}
        value={short(result.totals.spend)}
        sub={SPEND_PARTS.map(
          ({ key }) => `${t(`plan.chart.${key}`)} ${short(result.totals[key])}`,
        ).join(" · ")}
      />
      <Tile label={t("plan.tiles.monthly")} value={short(result.monthlyAverage)} />
      <Tile
        label={t("plan.tiles.schedule")}
        value={t("plan.tiles.months", { count: months })}
        sub={result.end ? `${formatMonth(result.start)} – ${formatMonth(result.end)}` : undefined}
      />
      {result.runsOut ? (
        <Tile
          label={t("plan.tiles.funds")}
          tone="bad"
          value={`⚠ ${t("plan.tiles.runsOut", { month: formatMonth(result.runsOut) })}`}
          sub={t("plan.tiles.short", {
            amount: short(-Math.min(...result.months.map((m) => m.balance))),
          })}
        />
      ) : (
        <Tile
          label={t("plan.tiles.funds")}
          value={t("plan.tiles.left", { amount: short(lastBalance) })}
          sub={
            result.monthsLeftAfterEnd === 0
              ? t("plan.tiles.lastsNone")
              : result.monthsLeftAfterEnd !== undefined
                ? t("plan.tiles.lasts", { count: result.monthsLeftAfterEnd })
                : undefined
          }
        />
      )}
    </div>
  );
}

/** What is missing or doesn't match, in plain words. */
export function PlanIssues({
  issues,
  org,
  process,
  roles,
}: {
  issues: PlanIssue[];
  org: Org;
  process: Process;
  roles: ReadonlyMap<string, Role>;
}) {
  const { t, lang } = useT();
  if (!issues.length) return null;
  const nodes = new Map<string, OrgNode>();
  const walk = (list: OrgNode[]) => {
    for (const node of list) {
      nodes.set(node.id, node);
      walk(node.children ?? []);
    }
  };
  walk(org.nodes);
  const phase = (id: string) => pickText(process.phases.find((p) => p.id === id)?.name, lang) || id;
  const node = (id: string) => nodeName(nodes.get(id), roles, lang) || id;
  const text = (issue: PlanIssue) => {
    switch (issue.kind) {
      case "no-duration":
        return t("plan.issues.noDuration", { phase: phase(issue.phase) });
      case "unknown-phase":
        return t("plan.issues.unknownPhase", { id: issue.phase });
      case "unknown-node":
        return t("plan.issues.unknownNode", { id: issue.node });
      case "unknown-role":
        return t("plan.issues.unknownRole", { id: issue.role });
      case "no-rate":
        return t("plan.issues.noRate", { name: node(issue.node) });
      case "contract-in-empty-phase":
        return t("plan.issues.emptyPhase", { name: node(issue.node), phase: phase(issue.phase) });
      case "funding-after-end":
        return t("plan.issues.lateFunding", { name: issue.name, month: formatMonth(issue.month) });
    }
  };
  return (
    <section className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <h3 className="font-semibold">{t("plan.issues.title", { count: issues.length })}</h3>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {issues.map((issue) => (
          <li key={JSON.stringify(issue)}>{text(issue)}</li>
        ))}
      </ul>
    </section>
  );
}

const th = "px-3 py-2 text-left text-xs font-semibold text-slate-500";
const td = "px-3 py-2 text-sm text-slate-800";

/** Cost per phase, with each phase's share of the total. */
export function PhaseCostTable({ result, process }: { result: PlanResult; process: Process }) {
  const { t, lang } = useT();
  const total = result.totals.spend || 1;
  return (
    <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <h3 className="px-4 pt-3 text-sm font-semibold text-slate-800">
        {t("plan.table.phaseTitle")}
      </h3>
      <table className="mt-1 w-full min-w-[34rem]">
        <thead>
          <tr className="border-b border-slate-100">
            <th className={th}>{t("plan.table.phase")}</th>
            <th className={th}>{t("plan.table.period")}</th>
            <th className={`${th} text-right`}>{t("plan.table.cost")}</th>
            <th className={`${th} text-right`}>{t("plan.table.share")}</th>
          </tr>
        </thead>
        <tbody>
          {result.phases
            .filter((p) => p.days > 0)
            .map((p) => (
              <tr key={p.phaseId} className="border-b border-slate-50">
                <td className={td}>
                  {pickText(process.phases.find((ph) => ph.id === p.phaseId)?.name, lang)}
                </td>
                <td className={`${td} tabular-nums text-slate-600`}>
                  {phaseSpan(p)} ({phaseLengthLabel(t, p)})
                </td>
                <td className={`${td} text-right tabular-nums`}>
                  {formatMoney(p.cost, result.currency, lang)}
                </td>
                <td className={`${td} text-right tabular-nums text-slate-600`}>
                  {Math.round((p.cost / total) * 100)}%
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </section>
  );
}

/** Who starts when, in order: the hiring schedule the plan implies. */
export function HiringTable({
  result,
  org,
  roles,
}: {
  result: PlanResult;
  org: Org;
  roles: ReadonlyMap<string, Role>;
}) {
  const { t, lang } = useT();
  const nodes = new Map<string, OrgNode>();
  const walk = (list: OrgNode[]) => {
    for (const node of list) {
      nodes.set(node.id, node);
      walk(node.children ?? []);
    }
  };
  walk(org.nodes);
  const rows = result.staff
    .filter((s) => s.joins || s.cost)
    .sort((a, b) => (a.joins ?? "9999").localeCompare(b.joins ?? "9999"));
  return (
    <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <h3 className="px-4 pt-3 text-sm font-semibold text-slate-800">
        {t("plan.table.hiringTitle")}
      </h3>
      <table className="mt-1 w-full min-w-[34rem]">
        <thead>
          <tr className="border-b border-slate-100">
            <th className={th}>{t("plan.table.who")}</th>
            <th className={th}>{t("plan.table.from")}</th>
            <th className={`${th} text-right`}>{t("plan.table.people")}</th>
            <th className={`${th} text-right`}>{t("plan.table.cost")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.nodeId} className="border-b border-slate-50">
              <td className={td}>
                {nodeName(nodes.get(s.nodeId), roles, lang)}
                {s.optional ? (
                  <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">
                    {t("plan.table.optional")}
                  </span>
                ) : null}
              </td>
              <td className={`${td} tabular-nums text-slate-600`}>
                {s.joins ? formatMonth(s.joins) : "–"}
              </td>
              <td className={`${td} text-right tabular-nums`}>{s.people}</td>
              <td className={`${td} text-right tabular-nums`}>
                {formatMoney(s.cost, result.currency, lang)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Every month in numbers: the table view behind both charts. */
export function MonthTable({ result }: { result: PlanResult }) {
  const { t, lang } = useT();
  const money = (n: number) => formatMoney(n, result.currency, lang);
  return (
    <details className="rounded-xl border border-slate-200 bg-white">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-800">
        {t("plan.table.monthTitle")}
      </summary>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem]">
          <thead>
            <tr className="border-b border-slate-100">
              <th className={th}>{t("plan.table.month")}</th>
              <th className={`${th} text-right`}>{t("plan.chart.people")}</th>
              {SPEND_PARTS.map(({ key }) => (
                <th key={key} className={`${th} text-right`}>
                  {t(`plan.chart.${key}`)}
                </th>
              ))}
              <th className={`${th} text-right`}>{t("plan.chart.income")}</th>
              <th className={`${th} text-right`}>{t("plan.chart.balance")}</th>
            </tr>
          </thead>
          <tbody>
            {result.months.map((row) => (
              <tr key={row.month} className="border-b border-slate-50">
                <td className={`${td} tabular-nums`}>{formatMonth(row.month)}</td>
                <td className={`${td} text-right tabular-nums`}>{row.people}</td>
                {SPEND_PARTS.map(({ key }) => (
                  <td key={key} className={`${td} text-right tabular-nums`}>
                    {money(row[key])}
                  </td>
                ))}
                <td className={`${td} text-right tabular-nums`}>
                  {row.income ? money(row.income) : ""}
                </td>
                <td
                  className={`${td} text-right tabular-nums ${row.balance < 0 ? "text-red-600" : ""}`}
                >
                  {money(row.balance)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** When each phase runs, without any money: for a plan shared without its costs. */
export function ScheduleTable({ result, process }: { result: PlanResult; process: Process }) {
  const { t, lang } = useT();
  const months = result.months.length;
  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
        {t("plan.scheduleOnly.notice")}
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Tile
          label={t("plan.tiles.schedule")}
          value={t("plan.tiles.months", { count: months })}
          sub={result.end ? `${formatMonth(result.start)} – ${formatMonth(result.end)}` : undefined}
        />
      </div>
      <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <h3 className="px-4 pt-3 text-sm font-semibold text-slate-800">
          {t("plan.scheduleOnly.title")}
        </h3>
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="px-4 py-2 font-medium">{t("plan.table.phase")}</th>
              <th className="px-4 py-2 font-medium">{t("plan.scheduleOnly.period")}</th>
            </tr>
          </thead>
          <tbody>
            {result.phases
              .filter((phase) => phase.startDate && phase.endDate)
              .map((phase) => (
                <tr key={phase.phaseId} className="border-b border-slate-100 last:border-0">
                  <td className="px-4 py-2">
                    {pickText(process.phases.find((p) => p.id === phase.phaseId)?.name, lang) ||
                      phase.phaseId}
                  </td>
                  <td className="px-4 py-2 tabular-nums text-slate-600">
                    {phase.startDate} – {phase.endDate}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
