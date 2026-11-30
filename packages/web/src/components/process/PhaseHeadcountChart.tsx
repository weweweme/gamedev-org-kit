import { type Involvement, type PhaseHeadcount, pickText } from "@gamedev-org-kit/core";
import type { Discipline, Process } from "@gamedev-org-kit/schema";
import { useState } from "react";
import { disciplineColor, disciplineLabel } from "../../disciplines";
import { useT } from "../../i18n";

const LEVELS: Involvement[] = ["lead", "core", "support"];

/** One hue, darker = more involved. Light steps carry numbers in the tooltip and row totals. */
const LEVEL_COLOR: Record<Involvement, string> = {
  lead: "#3730a3",
  core: "#6366f1",
  support: "#a5b4fc",
};

/** Optional nodes (contractors, later hires): hatched outline, so the core team reads first. */
const OPTIONAL_STYLE = {
  backgroundImage: "repeating-linear-gradient(135deg, #c7d2fe 0 2px, transparent 2px 5px)",
  border: "1px dashed #818cf8",
};

export function PhaseHeadcountChart({
  process,
  counts,
}: {
  process: Process;
  counts: PhaseHeadcount[];
}) {
  const { t, lang } = useT();
  const [hovered, setHovered] = useState<string>();
  const max = Math.max(1, ...counts.map((c) => c.total + c.optional));
  const estimated = counts.some((c) => c.estimatedNodes > 0);
  const anyOptional = counts.some((c) => c.optional > 0);

  return (
    <section className="max-w-5xl space-y-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800">{t("process.headcount.title")}</h3>
        <div className="flex items-center gap-3 text-xs text-slate-600">
          {LEVELS.map((level) => (
            <span key={level} className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: LEVEL_COLOR[level] }}
              />
              {t(`process.involvement.${level}`)}
            </span>
          ))}
          {anyOptional ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={OPTIONAL_STYLE} />
              {t("process.headcount.optional")}
            </span>
          ) : null}
        </div>
      </div>

      <ol className="space-y-1.5">
        {process.phases.map((phase, index) => {
          const count = counts[index];
          if (!count) return null;
          const disciplines = (Object.entries(count.byDiscipline) as [Discipline, number][]).sort(
            ([, a], [, b]) => b - a,
          );
          return (
            <li
              key={phase.id}
              className="relative flex items-center gap-3 rounded-md px-1 py-0.5 hover:bg-slate-50"
              onMouseEnter={() => setHovered(phase.id)}
              onMouseLeave={() => setHovered(undefined)}
            >
              <span className="w-40 shrink-0 truncate text-xs text-slate-600">
                {index + 1}. {pickText(phase.name, lang)}
              </span>
              <div className="flex h-4 flex-1 items-center gap-[2px]">
                <div
                  className="flex h-full gap-[2px]"
                  style={{ width: `${(count.total / max) * 100}%` }}
                >
                  {LEVELS.map((level) =>
                    count.byInvolvement[level] ? (
                      <span
                        key={level}
                        className="h-full first:rounded-l last:rounded-r"
                        style={{
                          flexGrow: count.byInvolvement[level],
                          backgroundColor: LEVEL_COLOR[level],
                        }}
                      />
                    ) : null,
                  )}
                </div>
                {count.optional ? (
                  <span
                    className="h-full rounded"
                    data-testid="optional-segment"
                    style={{ ...OPTIONAL_STYLE, width: `${(count.optional / max) * 100}%` }}
                  />
                ) : null}
              </div>
              <span className="w-28 shrink-0 whitespace-nowrap text-right text-xs tabular-nums">
                <span className="font-medium text-slate-800">
                  {t("common.people", { count: count.total })}
                </span>
                {count.optional ? (
                  <span className="text-slate-500">
                    {" "}
                    {t("process.headcount.plusOptional", { count: count.optional })}
                  </span>
                ) : null}
              </span>

              {hovered === phase.id && count.total + count.optional > 0 ? (
                <div className="pointer-events-none absolute top-full left-44 z-10 mt-1 w-64 space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg">
                  <div className="font-semibold text-slate-800">
                    {pickText(phase.name, lang)} · {t("common.totalPeople", { count: count.total })}
                  </div>
                  <ul className="space-y-0.5">
                    {LEVELS.map((level) => (
                      <li key={level} className="flex items-center justify-between text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-sm"
                            style={{ backgroundColor: LEVEL_COLOR[level] }}
                          />
                          {t(`process.involvement.${level}`)}
                        </span>
                        <span className="tabular-nums text-slate-800">
                          {t("common.people", { count: count.byInvolvement[level] })}
                        </span>
                      </li>
                    ))}
                    {count.optional ? (
                      <li className="flex items-center justify-between text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-sm" style={OPTIONAL_STYLE} />
                          {t("process.headcount.optional")}
                        </span>
                        <span className="tabular-nums text-slate-800">
                          {t("common.people", { count: count.optional })}
                        </span>
                      </li>
                    ) : null}
                  </ul>
                  <ul className="space-y-0.5 border-t border-slate-100 pt-2">
                    {disciplines.map(([discipline, people]) => (
                      <li
                        key={discipline}
                        className="flex items-center justify-between text-slate-600"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: disciplineColor(discipline) }}
                          />
                          {disciplineLabel(discipline)}
                        </span>
                        <span className="tabular-nums text-slate-800">
                          {t("common.people", { count: people })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <p className="text-xs text-slate-400">
        {t("process.headcount.note")}
        {estimated ? ` ${t("process.headcount.estimated")}` : ""}
        {anyOptional ? ` ${t("process.headcount.optionalNote")}` : ""}
      </p>
    </section>
  );
}
