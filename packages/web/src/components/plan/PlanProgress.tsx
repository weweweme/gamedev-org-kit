import {
  comparePlanProgress,
  type PlanResult,
  pickText,
  setActualSpend,
  setPhaseDone,
} from "@gamedev-org-kit/core";
import type { Plan, Process } from "@gamedev-org-kit/schema";
import { useMemo } from "react";
import { useT } from "../../i18n";
import { usePlans } from "../../planStore";
import { inputClass } from "../fields";
import { MoneyInput } from "./MoneyInput";
import { formatMoney, formatMoneyShort, formatMonth } from "./money";
import { ProgressChart } from "./PlanCharts";
import { Tile } from "./PlanSummary";

/** Today as "YYYY-MM-DD" in the user's own time zone. */
export const localToday = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const STATUS_TONE: Record<string, string> = {
  done: "bg-emerald-50 text-emerald-800",
  overdue: "bg-red-50 text-red-700",
  "in-progress": "bg-indigo-50 text-indigo-800",
  upcoming: "bg-slate-100 text-slate-600",
};

/** The plan against what really happened: finish dates, spending, and what they mean for launch. */
export function PlanProgress({
  plan,
  process,
  result,
  today = localToday(),
  hideCosts = false,
}: {
  plan: Plan;
  process: Process;
  result: PlanResult;
  today?: string;
  /** A plan shared without its costs: dates only. */
  hideCosts?: boolean;
}) {
  const { t, lang } = useT();
  const apply = usePlans((s) => s.apply);
  const edit = (change: (p: Plan) => Plan) => apply(plan.id, change);
  const report = useMemo(() => comparePlanProgress(plan, result, today), [plan, result, today]);
  const short = (n: number) => formatMoneyShort(n, result.currency, lang);
  const money = (n: number) => formatMoney(n, result.currency, lang);
  const variance = report.actualToDate - report.plannedToDate;
  const phaseName = (id: string) =>
    pickText(process.phases.find((p) => p.id === id)?.name, lang) || id;
  const slipText = (days: number) =>
    days > 0
      ? t("progress.late", { count: days })
      : days < 0
        ? t("progress.early", { count: -days })
        : t("progress.onTime");

  return (
    <div className="space-y-4">
      {report.hasProgress ? null : (
        <p className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
          {t("progress.intro")}
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Tile
          label={t("progress.tiles.launch")}
          tone={report.slipDays > 0 ? "bad" : undefined}
          value={report.projectedEnd ?? "–"}
          sub={
            report.plannedEnd
              ? `${t("progress.planned", { value: report.plannedEnd })} · ${slipText(report.slipDays)}`
              : undefined
          }
        />
        {hideCosts ? null : (
          <>
            <Tile
              label={t("progress.tiles.spent")}
              value={report.recordedMonths ? short(report.actualToDate) : "–"}
              sub={
                report.recordedMonths
                  ? t(report.plannedToDate ? "progress.spentSub" : "progress.spentSubNoPlan", {
                      diff: `${variance > 0 ? "+" : variance < 0 ? "−" : "±"}${short(Math.abs(variance))}`,
                      percent: report.plannedToDate
                        ? `${variance >= 0 ? "+" : "−"}${Math.round((Math.abs(variance) / report.plannedToDate) * 100)}%`
                        : "",
                      count: report.recordedMonths,
                    })
                  : t("progress.noSpending")
              }
            />
            <Tile
              label={t("progress.tiles.left")}
              tone={(report.projectedBalanceAtEnd ?? 0) < 0 ? "bad" : undefined}
              value={
                report.projectedBalanceAtEnd === undefined
                  ? "–"
                  : short(report.projectedBalanceAtEnd)
              }
              sub={
                report.plannedBalanceAtEnd === undefined
                  ? undefined
                  : `${t("progress.planned", { value: short(report.plannedBalanceAtEnd) })}${
                      report.extraCost
                        ? ` · ${t("progress.extraCost", { amount: short(report.extraCost) })}`
                        : ""
                    }`
              }
            />
          </>
        )}
      </div>

      <section
        aria-label={t("progress.phases.title")}
        className="rounded-xl border border-slate-200 bg-white px-4 py-3"
      >
        <h3 className="mb-2 text-sm font-semibold text-slate-800">{t("progress.phases.title")}</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="py-1.5 pr-3 font-medium">{t("progress.phases.phase")}</th>
                <th className="py-1.5 pr-3 font-medium">{t("progress.phases.plannedEnd")}</th>
                <th className="py-1.5 pr-3 font-medium">{t("progress.phases.done")}</th>
                <th className="py-1.5 pr-3 font-medium">{t("progress.phases.diff")}</th>
                <th className="py-1.5 font-medium">{t("progress.phases.status")}</th>
              </tr>
            </thead>
            <tbody>
              {report.phases
                .filter((phase) => phase.status !== "no-time")
                .map((phase) => (
                  <tr key={phase.phaseId} className="border-b border-slate-100 last:border-0">
                    <td className="py-1.5 pr-3">{phaseName(phase.phaseId)}</td>
                    <td className="py-1.5 pr-3 tabular-nums text-slate-600">{phase.plannedEnd}</td>
                    <td className="py-1.5 pr-3">
                      <input
                        type="date"
                        aria-label={t("progress.phases.doneOf", {
                          phase: phaseName(phase.phaseId),
                        })}
                        value={phase.done ?? ""}
                        onChange={(event) =>
                          edit((p) =>
                            setPhaseDone(p, phase.phaseId, event.target.value || undefined),
                          )
                        }
                        className={`${inputClass.replace("w-full ", "")} w-40`}
                      />
                    </td>
                    <td
                      className={`py-1.5 pr-3 tabular-nums ${(phase.slipDays ?? 0) > 0 ? "text-red-600" : "text-slate-600"}`}
                    >
                      {phase.slipDays === undefined ? "" : slipText(phase.slipDays)}
                    </td>
                    <td className="py-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs ${STATUS_TONE[phase.status] ?? ""}`}
                      >
                        {t(`progress.status.${phase.status}`)}
                      </span>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>

      {hideCosts ? null : (
        <>
          <ProgressChart result={result} process={process} report={report} />

          <section
            aria-label={t("progress.spending.title")}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3"
          >
            <h3 className="mb-1 text-sm font-semibold text-slate-800">
              {t("progress.spending.title")}
            </h3>
            <p className="mb-2 text-xs text-slate-500">{t("progress.spending.explain")}</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="py-1.5 pr-3 font-medium">{t("progress.spending.month")}</th>
                    <th className="py-1.5 pr-3 text-right font-medium">
                      {t("progress.chart.planned")}
                    </th>
                    <th className="py-1.5 pr-3 text-right font-medium">
                      {t("progress.chart.actual")}
                    </th>
                    <th className="py-1.5 text-right font-medium">{t("progress.phases.diff")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.spending.map((row) => {
                    const current = row.month === today.slice(0, 7);
                    const diff = row.actual === undefined ? undefined : row.actual - row.planned;
                    return (
                      <tr
                        key={row.month}
                        className={`border-b border-slate-100 last:border-0 ${current ? "bg-indigo-50/50" : ""}`}
                      >
                        <td className="py-1 pr-3">
                          {formatMonth(row.month)}
                          {current ? (
                            <span className="ml-1.5 text-xs text-indigo-700">
                              {t("progress.chart.today")}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-1 pr-3 text-right tabular-nums text-slate-600">
                          {money(row.planned)}
                        </td>
                        <td className="py-1 pr-3">
                          <MoneyInput
                            label={t("progress.spending.actualOf", {
                              month: formatMonth(row.month),
                            })}
                            value={row.actual}
                            onChange={(amount) => edit((p) => setActualSpend(p, row.month, amount))}
                            className="ml-auto w-36"
                          />
                        </td>
                        <td
                          className={`py-1 text-right tabular-nums ${(diff ?? 0) > 0 ? "text-red-600" : "text-slate-600"}`}
                        >
                          {diff === undefined
                            ? ""
                            : `${diff > 0 ? "+" : diff < 0 ? "−" : ""}${money(Math.abs(diff))}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
