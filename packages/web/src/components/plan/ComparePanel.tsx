import {
  computePlan,
  monthIndex,
  monthLabel,
  type PlanResult,
  pickText,
} from "@gamedev-org-kit/core";
import type { Plan } from "@gamedev-org-kit/schema";
import { useMemo, useState } from "react";
import { useT } from "../../i18n";
import { usePlans } from "../../planStore";
import { formatMoney, formatMoneyShort, formatMonth } from "./money";
import { usePlanSources } from "./resolve";

/** Two plans as series: fixed order, validated pair (indigo, teal). The second is dashed, so
 * both stay visible where the lines run together and identity never rests on color alone. */
const SERIES = ["#4f46e5", "#0d9488"] as const;
const DASH = [undefined, "6 4"] as const;
const HEIGHT = 220;
const PAD = { top: 16, right: 12, bottom: 22, left: 64 };

function useResult(plan: Plan | undefined): PlanResult | undefined {
  const { org, process, roles } = usePlanSources(plan);
  return useMemo(
    () => (plan && org && process ? computePlan(plan, org, process, roles) : undefined),
    [plan, org, process, roles],
  );
}

/** Money left per month for both plans on one calendar axis. */
export function BalanceCompare({
  results,
  names,
  currency,
}: {
  results: [PlanResult, PlanResult];
  names: [string, string];
  currency: string;
}) {
  const { t, lang } = useT();
  const [hover, setHover] = useState<number>();
  const width = 720;
  const starts = results.map((r) => monthIndex(r.start));
  const ends = results.map((r, i) => (starts[i] ?? 0) + r.months.length - 1);
  const first = Math.min(...starts);
  const last = Math.max(...ends);
  const count = Math.max(1, last - first + 1);
  const band = (width - PAD.left - PAD.right) / count;
  const values = results.flatMap((r) => r.months.map((m) => m.balance));
  const lo = Math.min(0, ...values);
  const hi = Math.max(1, ...values);
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo || 1)) * (HEIGHT - PAD.top - PAD.bottom);
  const cx = (i: number) => PAD.left + i * band + band / 2;
  const every = Math.max(1, Math.ceil(44 / band));
  const at = (r: number, i: number) => results[r]?.months[first + i - (starts[r] ?? 0)];

  return (
    <div className="relative">
      <div className="mb-2 flex items-center gap-4 text-xs text-slate-600">
        {names.map((name, i) => (
          <span key={name + String(i)} className="inline-flex items-center gap-1.5">
            <svg width="18" height="4" aria-hidden>
              <line
                x1="0"
                x2="18"
                y1="2"
                y2="2"
                stroke={SERIES[i]}
                strokeWidth={2}
                strokeDasharray={DASH[i]}
              />
            </svg>
            {name}
          </span>
        ))}
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: mouse-only hover; the table above has the numbers */}
      <div onMouseLeave={() => setHover(undefined)}>
        <svg
          width="100%"
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={t("plan.compare.chart")}
        >
          {[lo, 0, hi]
            .filter((v, i, list) => list.indexOf(v) === i)
            .map((v) => (
              <g key={v}>
                <line
                  x1={PAD.left}
                  x2={width - PAD.right}
                  y1={y(v)}
                  y2={y(v)}
                  stroke={v === 0 ? "#94a3b8" : "#f1f5f9"}
                />
                <text x={PAD.left - 6} y={y(v) + 3} fontSize={10} textAnchor="end" fill="#64748b">
                  {formatMoneyShort(v, currency, lang)}
                </text>
              </g>
            ))}
          {results.map((r, s) => (
            <path
              key={names[s] + String(s)}
              d={r.months
                .map(
                  (m, i) => `${i ? "L" : "M"}${cx((starts[s] ?? 0) - first + i)},${y(m.balance)}`,
                )
                .join("")}
              fill="none"
              stroke={SERIES[s]}
              strokeWidth={2}
              strokeDasharray={DASH[s]}
              strokeLinejoin="round"
            />
          ))}
          {Array.from({ length: count }, (_, i) =>
            i % every === 0 ? (
              <text
                key={monthLabel(first + i)}
                x={cx(i)}
                y={HEIGHT - 6}
                fontSize={10}
                textAnchor="middle"
                fill="#64748b"
              >
                {formatMonth(monthLabel(first + i), true)}
              </text>
            ) : null,
          )}
          {hover !== undefined ? (
            <line
              x1={cx(hover)}
              x2={cx(hover)}
              y1={PAD.top}
              y2={HEIGHT - PAD.bottom}
              stroke="#94a3b8"
            />
          ) : null}
          {Array.from({ length: count }, (_, i) => (
            // biome-ignore lint/a11y/noStaticElementInteractions: mouse-only hover; the table above has the numbers
            <rect
              key={`hit-${monthLabel(first + i)}`}
              x={PAD.left + i * band}
              y={PAD.top}
              width={band}
              height={HEIGHT - PAD.top - PAD.bottom}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            />
          ))}
        </svg>
      </div>
      {hover !== undefined ? (
        <div
          role="tooltip"
          className="pointer-events-none absolute top-6 right-2 w-72 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
        >
          <div className="mb-1 font-medium text-slate-900">
            {formatMonth(monthLabel(first + hover))}
          </div>
          {names.map((name, s) => {
            const row = at(s, hover);
            return (
              <div key={name + String(s)} className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-sm"
                    style={{ backgroundColor: SERIES[s] }}
                  />
                  <span className="truncate">{name}</span>
                </span>
                <span
                  className={`shrink-0 whitespace-nowrap tabular-nums ${row && row.balance < 0 ? "text-red-600" : ""}`}
                >
                  {row ? formatMoney(row.balance, currency, lang) : "–"}
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** Two plans side by side: the headline numbers and money left over time. */
export function ComparePanel({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const { t, lang } = useT();
  const docs = usePlans((s) => s.docs);
  const others = Object.values(docs).filter((p) => p.id !== plan.id);
  const [otherId, setOtherId] = useState(others[0]?.id);
  const other = otherId ? docs[otherId] : undefined;
  const a = useResult(plan);
  const b = useResult(other);
  const names: [string, string] = [
    pickText(plan.name, lang) || plan.id,
    pickText(other?.name, lang) || "",
  ];
  const currency = a?.currency ?? "KRW";
  const short = (n: number) => formatMoneyShort(n, currency, lang);
  const peak = (r: PlanResult) => Math.max(0, ...r.months.map((m) => m.people));
  const funds = (r: PlanResult) =>
    r.runsOut
      ? `⚠ ${t("plan.tiles.runsOut", { month: formatMonth(r.runsOut) })}`
      : t("plan.tiles.left", { amount: short(r.months.at(-1)?.balance ?? 0) });

  const rows: [string, (r: PlanResult) => string][] = [
    [t("plan.tiles.total"), (r) => short(r.totals.spend)],
    [t("plan.chart.staff"), (r) => short(r.totals.staff)],
    [t("plan.chart.contracts"), (r) => short(r.totals.contracts)],
    [t("plan.chart.fixed"), (r) => short(r.totals.fixed)],
    [t("plan.tiles.monthly"), (r) => short(r.monthlyAverage)],
    [
      t("plan.tiles.schedule"),
      (r) =>
        r.end
          ? `${formatMonth(r.start)} – ${formatMonth(r.end)} (${t("plan.tiles.months", { count: r.months.length })})`
          : "–",
    ],
    [t("plan.compare.peak"), (r) => t("common.people", { count: peak(r) })],
    [t("plan.tiles.funds"), funds],
  ];

  return (
    <section aria-label={t("plan.compare.title")} className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-slate-800">{t("plan.compare.title")}</h3>
        {others.length ? (
          <select
            aria-label={t("plan.compare.with")}
            value={otherId}
            onChange={(e) => setOtherId(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
          >
            {others.map((p) => (
              <option key={p.id} value={p.id}>
                {pickText(p.name, lang) || p.id}
              </option>
            ))}
          </select>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          className="ml-auto rounded-md border border-slate-200 px-2.5 py-1 text-sm text-slate-700 hover:bg-slate-100"
        >
          {t("plan.compare.close")}
        </button>
      </div>
      {!others.length ? (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
          {t("plan.compare.none")}
        </p>
      ) : a && b ? (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="px-3 py-2 text-left text-xs font-semibold text-slate-500" />
                  {names.map((name, i) => (
                    <th
                      key={name + String(i)}
                      className="px-3 py-2 text-right text-xs font-semibold text-slate-700"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 rounded-sm"
                          style={{ backgroundColor: SERIES[i] }}
                        />
                        {name}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, value]) => (
                  <tr key={label} className="border-b border-slate-50">
                    <td className="px-3 py-2 text-slate-600">{label}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-900">{value(a)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-900">{value(b)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <h4 className="mb-1 text-sm font-semibold text-slate-800">
              {t("plan.chart.balanceTitle")}
            </h4>
            <BalanceCompare results={[a, b]} names={names} currency={currency} />
          </div>
        </>
      ) : (
        <p className="text-sm text-slate-500">{t("plan.missingSource")}</p>
      )}
    </section>
  );
}
