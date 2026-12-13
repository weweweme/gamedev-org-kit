import type { PhaseDuration, PlanPhase } from "@gamedev-org-kit/core";
import type { PlanPhaseEntry } from "@gamedev-org-kit/schema";
import type { TFunction } from "i18next";
import { useT } from "../../i18n";
import { inputClass } from "../fields";
import { formatMonth } from "./money";

const fieldClass = inputClass.replace("w-full ", "");
type Unit = PlanPhase["unit"];

const unitOf = (entry: PlanPhaseEntry | undefined): Unit =>
  entry?.weeks !== undefined ? "weeks" : entry?.cycles !== undefined ? "cycles" : "months";

/** Rough weeks in an entry, to carry the length over when the unit changes. */
function weeksOf(entry: PlanPhaseEntry | undefined): number {
  if (!entry) return 0;
  if (entry.weeks !== undefined) return entry.weeks;
  if (entry.cycles !== undefined) return entry.cycles * (entry.cycleWeeks ?? 2);
  return Math.round((entry.months ?? 0) * 4.35);
}

/** "2027.02.01" from "2027-02-01". */
export const formatDay = (day: string) => day.replaceAll("-", ".");

/** When a phase runs, as the calendar shows it: months for month entries, days otherwise. */
export function phaseSpan(info: PlanPhase | undefined): string | undefined {
  if (!info?.days) return undefined;
  // Whole months that start on the 1st read as months; anything else as days.
  if (info.unit === "months" && info.startDate.endsWith("-01"))
    return `${formatMonth(info.start)} – ${formatMonth(info.end ?? info.start)}`;
  return `${formatDay(info.startDate)} – ${formatDay(info.endDate ?? info.startDate)}`;
}

/** A phase's length as entered: "4개월", "6주", "2주 × 10회". */
export function phaseLengthLabel(t: TFunction, phase: PlanPhase): string {
  if (phase.cycles)
    return t("plan.phases.cycleLength", { weeks: phase.cycles.weeks, count: phase.cycles.count });
  if (phase.unit === "weeks") return t("plan.phases.weekLength", { count: phase.weeks ?? 0 });
  return t("plan.tiles.months", { count: Math.round(phase.months) });
}

/** Length of one phase: months, weeks, or cycles × weeks per cycle (sprints, milestones). */
export function PhaseDurationField({
  name,
  entry,
  repeats,
  onChange,
}: {
  name: string;
  entry: PlanPhaseEntry | undefined;
  repeats: boolean;
  onChange: (duration: PhaseDuration) => void;
}) {
  const { t } = useT();
  const unit = unitOf(entry);
  const number = (label: string, value: number, max: number, set: (n: number) => void, min = 0) => (
    <input
      type="number"
      min={min}
      max={max}
      aria-label={label}
      value={value}
      onChange={(e) => set(Number(e.target.value))}
      className={`${fieldClass} w-16 text-right tabular-nums`}
    />
  );

  return (
    <div className="flex shrink-0 items-center gap-1.5 text-xs text-slate-500">
      {unit === "months" ? (
        number(t("plan.phases.months", { name }), entry?.months ?? 0, 120, (months) =>
          onChange({ months }),
        )
      ) : unit === "weeks" ? (
        number(t("plan.phases.weeks", { name }), entry?.weeks ?? 0, 520, (weeks) =>
          onChange({ weeks }),
        )
      ) : (
        <>
          {number(
            t("plan.phases.cycleWeeks", { name }),
            entry?.cycleWeeks ?? 2,
            26,
            (cycleWeeks) => onChange({ cycles: entry?.cycles ?? 0, cycleWeeks }),
            1,
          )}
          <span>{t("plan.phases.weeksTimes")}</span>
          {number(t("plan.phases.cycles", { name }), entry?.cycles ?? 0, 500, (cycles) =>
            onChange({ cycles, cycleWeeks: entry?.cycleWeeks ?? 2 }),
          )}
        </>
      )}
      <select
        aria-label={t("plan.phases.unitLabel", { name })}
        value={unit}
        onChange={(e) => {
          const next = e.target.value as Unit;
          const weeks = weeksOf(entry);
          if (next === "months") onChange({ months: Math.round(weeks / 4.35) });
          else if (next === "weeks") onChange({ weeks });
          else onChange({ cycles: Math.max(1, Math.round(weeks / 2)), cycleWeeks: 2 });
        }}
        className={`${fieldClass} w-auto py-1 pr-6 pl-1.5`}
      >
        <option value="months">{t("plan.phases.unit")}</option>
        <option value="weeks">{t("plan.phases.unitWeeks")}</option>
        <option value="cycles">
          {repeats ? `${t("plan.phases.unitCycles")} ↻` : t("plan.phases.unitCycles")}
        </option>
      </select>
    </div>
  );
}
