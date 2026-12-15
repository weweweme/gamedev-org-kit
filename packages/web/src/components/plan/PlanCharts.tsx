import {
  type PlanMonthRow,
  type PlanProgressReport,
  type PlanResult,
  pickText,
} from "@gamedev-org-kit/core";
import type { Process } from "@gamedev-org-kit/schema";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { formatMoney, formatMoneyShort, formatMonth } from "./money";

/** Spend parts, in stacking order. Validated categorical trio (CVD-safe on white). */
export const SPEND_PARTS = [
  { key: "staff", color: "#4f46e5" },
  { key: "contracts", color: "#0d9488" },
  { key: "fixed", color: "#d97706" },
] as const;

const BALANCE = "#4f46e5";
const NEGATIVE = "#dc2626";
const HEIGHT = 200;
const PAD = { top: 22, right: 12, bottom: 22, left: 64 };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(280, entry.contentRect.width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** About four round tick values between min and max (including 0). */
function ticks(min: number, max: number): number[] {
  const span = max - min || 1;
  const raw = span / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  // Money is in whole units, so steps never go below 1.
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? raw);
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(v);
  return out;
}

function ChartFrame({
  title,
  legend,
  children,
}: {
  title: string;
  legend?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
        {legend}
      </div>
      {children}
    </section>
  );
}

function Tooltip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  const left = Math.min(Math.max(x + 12, 0), width - 210);
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute top-2 z-10 w-52 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-lg"
      style={{ left }}
    >
      {children}
    </div>
  );
}

function MonthDetail({
  row,
  result,
  process,
}: {
  row: PlanMonthRow;
  result: PlanResult;
  process: Process;
}) {
  const { t, lang } = useT();
  const money = (n: number) => formatMoney(n, result.currency, lang);
  const phase = process.phases.find((p) => p.id === row.phaseId);
  return (
    <>
      <div className="mb-1 flex justify-between font-medium text-slate-900">
        <span>{formatMonth(row.month)}</span>
        <span className="truncate pl-2 text-slate-500">{pickText(phase?.name, lang)}</span>
      </div>
      <ul className="space-y-0.5">
        {SPEND_PARTS.map(({ key, color }) => (
          <li key={key} className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: color }} />
              {t(`plan.chart.${key}`)}
            </span>
            <span className="tabular-nums">{money(row[key])}</span>
          </li>
        ))}
        {row.income ? (
          <li className="flex justify-between">
            <span>{t("plan.chart.income")}</span>
            <span className="tabular-nums">+{money(row.income)}</span>
          </li>
        ) : null}
        <li className="flex justify-between border-t border-slate-100 pt-1 font-medium text-slate-900">
          <span>{t("plan.chart.balance")}</span>
          <span className={`tabular-nums ${row.balance < 0 ? "text-red-600" : ""}`}>
            {money(row.balance)}
          </span>
        </li>
        <li className="flex justify-between text-slate-500">
          <span>{t("plan.chart.people")}</span>
          <span className="tabular-nums">{t("common.people", { count: row.people })}</span>
        </li>
      </ul>
    </>
  );
}

/** Shared x scale: one band per month, labels thinned to fit, phase boundaries marked. */
function useMonthScale(result: PlanResult, width: number) {
  const inner = width - PAD.left - PAD.right;
  const band = inner / Math.max(1, result.months.length);
  const every = Math.max(1, Math.ceil(44 / band));
  const x = (i: number) => PAD.left + i * band;
  return { band, every, x, inner };
}

function PhaseMarks({
  result,
  process,
  x,
}: {
  result: PlanResult;
  process: Process;
  x: (i: number) => number;
}) {
  const { lang } = useT();
  // Side-by-side phases have no boundaries to mark.
  if (result.concurrent) return null;
  return (
    <g>
      {result.phases.map((phase) => {
        if (!phase.days) return null;
        const name = pickText(process.phases.find((p) => p.id === phase.phaseId)?.name, lang);
        const left = x(phase.from);
        const space = x(phase.to) - left;
        // Hangul is about one em wide at 10px; leave room before the next boundary.
        const fit = Math.floor((space - 10) / 10.5);
        const cycle = phase.cycles ? (phase.to - phase.from) / phase.cycles.count : 0;
        const cycleGap = cycle ? x(phase.from + cycle) - left : 0;
        return (
          <g key={phase.phaseId}>
            {phase.from > 0 ? (
              <line
                x1={left}
                x2={left}
                y1={PAD.top - 14}
                y2={HEIGHT - PAD.bottom}
                stroke="#cbd5e1"
                strokeDasharray="3 3"
              />
            ) : null}
            {phase.cycles && cycleGap >= 5
              ? Array.from({ length: phase.cycles.count - 1 }, (_, i) => {
                  const cx = x(phase.from + cycle * (i + 1));
                  return (
                    <line
                      // biome-ignore lint/suspicious/noArrayIndexKey: one tick per cycle boundary
                      key={i}
                      x1={cx}
                      x2={cx}
                      y1={PAD.top - 2}
                      y2={PAD.top + 3}
                      stroke="#94a3b8"
                    />
                  );
                })
              : null}
            {fit > 1 ? (
              <text x={left + 4} y={PAD.top - 6} fontSize={10} fill="#64748b">
                <title>{name}</title>
                {name.length > fit ? `${name.slice(0, fit - 1)}…` : name}
              </text>
            ) : null}
          </g>
        );
      })}
    </g>
  );
}

function MonthLabels({
  result,
  x,
  band,
  every,
}: {
  result: PlanResult;
  x: (i: number) => number;
  band: number;
  every: number;
}) {
  return (
    <g>
      {result.months.map((row, i) =>
        i % every === 0 ? (
          <text
            key={row.month}
            x={x(i) + band / 2}
            y={HEIGHT - 6}
            fontSize={10}
            textAnchor="middle"
            fill="#64748b"
          >
            {formatMonth(row.month, true)}
          </text>
        ) : null,
      )}
    </g>
  );
}

function YAxis({
  values,
  y,
  width,
  currency,
}: {
  values: number[];
  y: (v: number) => number;
  width: number;
  currency: string;
}) {
  const { lang } = useT();
  return (
    <g>
      {values.map((v) => (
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
    </g>
  );
}

/** Money left at the end of each month. Below zero turns red. */
export function BalanceChart({ result, process }: { result: PlanResult; process: Process }) {
  const { t } = useT();
  const { ref, width } = useWidth();
  const [hover, setHover] = useState<number>();
  const { band, every, x } = useMonthScale(result, width);
  const values = result.months.map((row) => row.balance);
  const lo = Math.min(0, ...values);
  const hi = Math.max(1, ...values);
  const yTicks = ticks(lo, hi);
  const top = Math.max(hi, ...yTicks);
  const bottom = Math.min(lo, ...yTicks);
  const y = (v: number) =>
    PAD.top + ((top - v) / (top - bottom || 1)) * (HEIGHT - PAD.top - PAD.bottom);
  const cx = (i: number) => x(i) + band / 2;
  const line = values.map((v, i) => `${i ? "L" : "M"}${cx(i)},${y(v)}`).join("");
  const area = `${line}L${cx(values.length - 1)},${y(0)}L${cx(0)},${y(0)}Z`;
  const row = hover === undefined ? undefined : result.months[hover];

  return (
    <ChartFrame title={t("plan.chart.balanceTitle")}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: mouse-only hover; the month table is the keyboard view */}
      <div ref={ref} className="relative" onMouseLeave={() => setHover(undefined)}>
        <svg width={width} height={HEIGHT} role="img" aria-label={t("plan.chart.balanceTitle")}>
          <YAxis values={yTicks} y={y} width={width} currency={result.currency} />
          <PhaseMarks result={result} process={process} x={x} />
          <path d={area} fill={BALANCE} opacity={0.08} />
          <path d={line} fill="none" stroke={BALANCE} strokeWidth={2} strokeLinejoin="round" />
          {values.map((v, i) =>
            v < 0 ? (
              <circle
                // biome-ignore lint/suspicious/noArrayIndexKey: one point per month
                key={i}
                cx={cx(i)}
                cy={y(v)}
                r={4}
                fill={NEGATIVE}
                stroke="#fff"
                strokeWidth={2}
              />
            ) : null,
          )}
          {hover !== undefined ? (
            <>
              <line
                x1={cx(hover)}
                x2={cx(hover)}
                y1={PAD.top}
                y2={HEIGHT - PAD.bottom}
                stroke="#94a3b8"
              />
              <circle
                cx={cx(hover)}
                cy={y(values[hover] ?? 0)}
                r={4}
                fill={BALANCE}
                stroke="#fff"
                strokeWidth={2}
              />
            </>
          ) : null}
          <MonthLabels result={result} x={x} band={band} every={every} />
          {result.months.map((m, i) => (
            // biome-ignore lint/a11y/noStaticElementInteractions: mouse-only hover; the month table is the keyboard view
            <rect
              key={m.month}
              x={x(i)}
              y={PAD.top}
              width={band}
              height={HEIGHT - PAD.top - PAD.bottom}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            />
          ))}
        </svg>
        {row && hover !== undefined ? (
          <Tooltip x={cx(hover)} width={width}>
            <MonthDetail row={row} result={result} process={process} />
          </Tooltip>
        ) : null}
      </div>
    </ChartFrame>
  );
}

/** Spend per month, stacked: salaries, contracts, fixed costs. */
export function SpendChart({ result, process }: { result: PlanResult; process: Process }) {
  const { t } = useT();
  const { ref, width } = useWidth();
  const [hover, setHover] = useState<number>();
  const { band, every, x } = useMonthScale(result, width);
  const hi = Math.max(1, ...result.months.map((row) => row.spend));
  const yTicks = ticks(0, hi);
  const top = Math.max(hi, ...yTicks);
  const y = (v: number) => PAD.top + ((top - v) / top) * (HEIGHT - PAD.top - PAD.bottom);
  const barWidth = Math.max(2, Math.min(28, band - 2));
  const row = hover === undefined ? undefined : result.months[hover];

  return (
    <ChartFrame
      title={t("plan.chart.spendTitle")}
      legend={
        <div className="flex items-center gap-3 text-xs text-slate-600">
          {SPEND_PARTS.map(({ key, color }) => (
            <span key={key} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
              {t(`plan.chart.${key}`)}
            </span>
          ))}
        </div>
      }
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: mouse-only hover; the month table is the keyboard view */}
      <div ref={ref} className="relative" onMouseLeave={() => setHover(undefined)}>
        <svg width={width} height={HEIGHT} role="img" aria-label={t("plan.chart.spendTitle")}>
          <YAxis values={yTicks} y={y} width={width} currency={result.currency} />
          <PhaseMarks result={result} process={process} x={x} />
          {result.months.map((m, i) => {
            let base = 0;
            const left = x(i) + (band - barWidth) / 2;
            return (
              <g key={m.month} opacity={hover === undefined || hover === i ? 1 : 0.55}>
                {SPEND_PARTS.map(({ key, color }) => {
                  const value = m[key];
                  if (!value) return null;
                  const y0 = y(base);
                  base += value;
                  const y1 = y(base);
                  return (
                    <rect
                      key={key}
                      x={left}
                      y={y1}
                      width={barWidth}
                      height={Math.max(1, y0 - y1)}
                      rx={Math.min(2, barWidth / 4)}
                      fill={color}
                      stroke="#fff"
                      strokeWidth={barWidth > 6 ? 1 : 0}
                    />
                  );
                })}
              </g>
            );
          })}
          <MonthLabels result={result} x={x} band={band} every={every} />
          {result.months.map((m, i) => (
            // biome-ignore lint/a11y/noStaticElementInteractions: mouse-only hover; the month table is the keyboard view
            <rect
              key={m.month}
              x={x(i)}
              y={PAD.top}
              width={band}
              height={HEIGHT - PAD.top - PAD.bottom}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            />
          ))}
        </svg>
        {row && hover !== undefined ? (
          <Tooltip x={x(hover) + band / 2} width={width}>
            <MonthDetail row={row} result={result} process={process} />
          </Tooltip>
        ) : null}
      </div>
    </ChartFrame>
  );
}

const PLANNED = "#94a3b8";
const ACTUAL = "#4f46e5";

/**
 * Spend added up month by month: the plan (dashed) against what was really spent (solid), the
 * actual line running as far as months are recorded without a gap.
 */
export function ProgressChart({
  result,
  process,
  report,
}: {
  result: PlanResult;
  process: Process;
  report: PlanProgressReport;
}) {
  const { t, lang } = useT();
  const { ref, width } = useWidth();
  const [hover, setHover] = useState<number>();
  const { band, every, x } = useMonthScale(result, width);
  const cx = (i: number) => x(i) + band / 2;
  const planned: number[] = [];
  const actual: number[] = [];
  let sumPlanned = 0;
  let sumActual = 0;
  let gap = false;
  for (const row of report.spending) {
    sumPlanned += row.planned;
    planned.push(sumPlanned);
    if (row.actual === undefined) gap = true;
    if (!gap) {
      sumActual += row.actual ?? 0;
      actual.push(sumActual);
    }
  }
  const hi = Math.max(1, ...planned, ...actual);
  const yTicks = ticks(0, hi);
  const top = Math.max(hi, ...yTicks);
  const y = (v: number) => PAD.top + ((top - v) / top) * (HEIGHT - PAD.top - PAD.bottom);
  const path = (values: number[]) =>
    values.map((v, i) => `${i ? "L" : "M"}${cx(i)},${y(v)}`).join("");
  const todayIndex = report.spending.findIndex((row) => row.month === report.today.slice(0, 7));
  const money = (n: number) => formatMoney(n, result.currency, lang);

  return (
    <ChartFrame
      title={t("progress.chart.title")}
      legend={
        <div className="flex items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <svg width="16" height="4" aria-hidden>
              <line
                x1="0"
                x2="16"
                y1="2"
                y2="2"
                stroke={PLANNED}
                strokeWidth={2}
                strokeDasharray="4 3"
              />
            </svg>
            {t("progress.chart.planned")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <svg width="16" height="4" aria-hidden>
              <line x1="0" x2="16" y1="2" y2="2" stroke={ACTUAL} strokeWidth={2} />
            </svg>
            {t("progress.chart.actual")}
          </span>
        </div>
      }
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: mouse-only hover; the spending table is the keyboard view */}
      <div ref={ref} className="relative" onMouseLeave={() => setHover(undefined)}>
        <svg width={width} height={HEIGHT} role="img" aria-label={t("progress.chart.title")}>
          <YAxis values={yTicks} y={y} width={width} currency={result.currency} />
          <PhaseMarks result={result} process={process} x={x} />
          {todayIndex >= 0 ? (
            <g>
              <line
                x1={cx(todayIndex)}
                x2={cx(todayIndex)}
                y1={PAD.top}
                y2={HEIGHT - PAD.bottom}
                stroke="#0f172a"
                strokeDasharray="2 3"
              />
              <text x={cx(todayIndex) + 4} y={PAD.top + 10} fontSize={10} fill="#0f172a">
                {t("progress.chart.today")}
              </text>
            </g>
          ) : null}
          <path
            d={path(planned)}
            fill="none"
            stroke={PLANNED}
            strokeWidth={2}
            strokeDasharray="5 4"
          />
          {actual.length ? (
            <path
              d={path(actual)}
              fill="none"
              stroke={ACTUAL}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          ) : null}
          {actual.length ? (
            <circle
              cx={cx(actual.length - 1)}
              cy={y(actual[actual.length - 1] ?? 0)}
              r={4}
              fill={ACTUAL}
              stroke="#fff"
              strokeWidth={2}
            />
          ) : null}
          {hover !== undefined ? (
            <line
              x1={cx(hover)}
              x2={cx(hover)}
              y1={PAD.top}
              y2={HEIGHT - PAD.bottom}
              stroke="#94a3b8"
            />
          ) : null}
          <MonthLabels result={result} x={x} band={band} every={every} />
          {result.months.map((m, i) => (
            // biome-ignore lint/a11y/noStaticElementInteractions: mouse-only hover; the spending table is the keyboard view
            <rect
              key={m.month}
              x={x(i)}
              y={PAD.top}
              width={band}
              height={HEIGHT - PAD.top - PAD.bottom}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            />
          ))}
        </svg>
        {hover !== undefined && report.spending[hover] ? (
          <Tooltip x={cx(hover)} width={width}>
            <div className="mb-1 font-medium text-slate-900">
              {formatMonth(report.spending[hover]?.month ?? "")}
            </div>
            <ul className="space-y-0.5">
              <li className="flex justify-between">
                <span>{t("progress.chart.planned")}</span>
                <span className="tabular-nums">{money(planned[hover] ?? 0)}</span>
              </li>
              <li className="flex justify-between">
                <span>{t("progress.chart.actual")}</span>
                <span className="tabular-nums">
                  {actual[hover] === undefined ? "–" : money(actual[hover] ?? 0)}
                </span>
              </li>
            </ul>
          </Tooltip>
        ) : null}
      </div>
    </ChartFrame>
  );
}
