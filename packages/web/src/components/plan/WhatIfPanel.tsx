import {
  applyWhatIf,
  computePlan,
  isNoWhatIf,
  NO_WHAT_IF,
  type PlanResult,
  type WhatIf,
} from "@gamedev-org-kit/core";
import type { Org, Plan, Process, Role } from "@gamedev-org-kit/schema";
import { useMemo, useState } from "react";
import { uniqueDocId } from "../../docStore";
import { useT } from "../../i18n";
import { usePlans } from "../../planStore";
import { BalanceCompare } from "./ComparePanel";
import { MoneyInput } from "./MoneyInput";
import { formatMoneyShort, formatMonth } from "./money";

type Lever = "duration" | "staffCost" | "fixedCost" | "delayMonths";
const SLIDERS: { key: Lever; min: number; max: number; step: number; percent: boolean }[] = [
  { key: "duration", min: 0.5, max: 2, step: 0.05, percent: true },
  { key: "staffCost", min: 0.5, max: 2, step: 0.05, percent: true },
  { key: "fixedCost", min: 0, max: 2, step: 0.1, percent: true },
  { key: "delayMonths", min: 0, max: 12, step: 1, percent: false },
];

/**
 * "만약에": move a few levers and see at once how the launch month, spending and runway change
 * against the plan as it is. Nothing is saved unless "Save as a copy" is pressed.
 */
export function WhatIfPanel({
  plan,
  org,
  process,
  roles,
  result,
}: {
  plan: Plan;
  org: Org;
  process: Process;
  roles: ReadonlyMap<string, Role>;
  result: PlanResult;
}) {
  const { t, lang } = useT();
  const docs = usePlans((s) => s.docs);
  const put = usePlans((s) => s.put);
  const open = usePlans((s) => s.open);
  const [levers, setLevers] = useState<WhatIf>(NO_WHAT_IF);
  const [forPlan, setForPlan] = useState(plan.id);
  if (forPlan !== plan.id) {
    setForPlan(plan.id);
    setLevers(NO_WHAT_IF);
  }
  const fundingName = t("whatIf.fundingName");
  const changed = useMemo(
    () => applyWhatIf(plan, levers, fundingName),
    [plan, levers, fundingName],
  );
  const after = useMemo(
    () => computePlan(changed, org, process, roles),
    [changed, org, process, roles],
  );
  const short = (n: number) => formatMoneyShort(n, result.currency, lang);
  const set = (key: keyof WhatIf, value: number) => setLevers((l) => ({ ...l, [key]: value }));
  const rest = isNoWhatIf(levers);

  const end = (r: PlanResult) => (r.end ? formatMonth(r.end) : "–");
  const funds = (r: PlanResult) =>
    r.runsOut
      ? t("whatIf.runsOut", { month: formatMonth(r.runsOut) })
      : t("whatIf.left", { amount: short(r.months.at(-1)?.balance ?? 0) });
  const rows: { label: string; before: string; after: string; better?: boolean }[] = [
    {
      label: t("whatIf.rows.end"),
      before: end(result),
      after: end(after),
      better: (after.end ?? "") <= (result.end ?? ""),
    },
    {
      label: t("whatIf.rows.spend"),
      before: short(result.totals.spend),
      after: short(after.totals.spend),
      better: after.totals.spend <= result.totals.spend,
    },
    {
      label: t("whatIf.rows.monthly"),
      before: short(result.monthlyAverage),
      after: short(after.monthlyAverage),
      better: after.monthlyAverage <= result.monthlyAverage,
    },
    {
      label: t("whatIf.rows.funds"),
      before: funds(result),
      after: funds(after),
      better:
        !after.runsOut &&
        (after.months.at(-1)?.balance ?? 0) >= (result.months.at(-1)?.balance ?? 0),
    },
  ];

  return (
    <div className="space-y-4">
      <section
        aria-label={t("whatIf.levers")}
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-slate-800">{t("whatIf.title")}</h3>
          <p className="w-full text-xs text-slate-500 sm:w-auto sm:flex-1">{t("whatIf.explain")}</p>
        </div>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {SLIDERS.map(({ key, min, max, step, percent }) => {
            const value = levers[key];
            const shown = percent
              ? `${Math.round(value * 100)}%`
              : value
                ? t("whatIf.monthsLater", { count: value })
                : t("whatIf.notDelayed");
            return (
              <label key={key} className="block space-y-1 text-sm">
                <span className="flex justify-between text-slate-700">
                  <span>{t(`whatIf.lever.${key}`)}</span>
                  <span className="tabular-nums font-medium text-slate-900">{shown}</span>
                </span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={value}
                  aria-valuetext={shown}
                  onChange={(e) => set(key, Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </label>
            );
          })}
          <div className="space-y-1 text-sm">
            <span aria-hidden className="block text-slate-700">
              {t("whatIf.lever.extraFunding")}
            </span>
            <MoneyInput
              label={t("whatIf.lever.extraFunding")}
              value={levers.extraFunding || undefined}
              onChange={(v) => set("extraFunding", v ?? 0)}
              placeholder="0"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <button
            type="button"
            disabled={rest}
            onClick={() => setLevers(NO_WHAT_IF)}
            className="rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-50 disabled:opacity-40"
          >
            {t("whatIf.reset")}
          </button>
          <button
            type="button"
            disabled={rest}
            onClick={() => {
              const id = uniqueDocId(`${plan.id}-what-if`, Object.keys(docs));
              const suffix = t("whatIf.copySuffix");
              put({
                ...changed,
                id,
                name: Object.fromEntries(
                  Object.entries(plan.name).map(([code, text]) => [code, `${text} (${suffix})`]),
                ),
              });
              open(id);
            }}
            className="rounded-md bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-700 disabled:opacity-40"
          >
            {t("whatIf.save")}
          </button>
        </div>
      </section>

      <section
        aria-label={t("whatIf.result")}
        className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4"
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500">
              <th className="py-1.5 pr-3 font-medium">{t("whatIf.rows.item")}</th>
              <th className="py-1.5 pr-3 font-medium">{t("whatIf.now")}</th>
              <th className="py-1.5 font-medium">{t("whatIf.title")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-t border-slate-100">
                <th scope="row" className="py-1.5 pr-3 text-left font-normal text-slate-600">
                  {row.label}
                </th>
                <td className="py-1.5 pr-3 tabular-nums text-slate-800">{row.before}</td>
                <td
                  className={`py-1.5 tabular-nums font-medium ${
                    row.before === row.after
                      ? "text-slate-800"
                      : row.better
                        ? "text-emerald-700"
                        : "text-red-700"
                  }`}
                >
                  {row.after}
                  {row.before !== row.after ? (
                    <span className="sr-only">
                      {" "}
                      ({row.better ? t("whatIf.better") : t("whatIf.worse")})
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="mb-2 text-sm font-semibold text-slate-800">{t("whatIf.balance")}</h3>
        <BalanceCompare
          results={[result, after]}
          names={[t("whatIf.now"), t("whatIf.title")]}
          currency={result.currency}
        />
      </section>
    </div>
  );
}
