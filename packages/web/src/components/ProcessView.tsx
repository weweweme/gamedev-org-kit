import { pickText } from "@gamedev-org-kit/core";
import type { Phase, PhaseRole } from "@gamedev-org-kit/schema";
import { processes, rolesById } from "../data";
import { disciplineColor } from "../disciplines";
import { useT } from "../i18n";
import { useView } from "../store";

function RoleChip({ role: id, involvement }: PhaseRole) {
  const { t, lang } = useT();
  const selectRole = useView((s) => s.selectRole);
  const role = rolesById.get(id);
  const color = disciplineColor(role?.discipline);
  return (
    <button
      type="button"
      onClick={() => selectRole(id)}
      className={[
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs hover:border-slate-500",
        involvement === "lead" ? "font-semibold" : "",
        involvement === "support" ? "border-dashed text-slate-500" : "text-slate-700",
      ].join(" ")}
      style={{ borderColor: involvement === "lead" ? color : undefined }}
      title={t(`process.involvement.${involvement}`)}
    >
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
      {pickText(role?.name, lang) || id}
    </button>
  );
}

function PhaseCard({ phase, index }: { phase: Phase; index: number }) {
  const { t, lang } = useT();
  const byInvolvement = (level: PhaseRole["involvement"]) =>
    (phase.roles ?? []).filter((r) => r.involvement === level);

  return (
    <article className="flex w-80 shrink-0 flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="space-y-1">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
            {index + 1}
          </span>
          {phase.repeats ? (
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">
              {t("process.repeats")}
            </span>
          ) : null}
          {phase.typicalDuration ? <span>{pickText(phase.typicalDuration, lang)}</span> : null}
        </div>
        <h3 className="text-base font-semibold text-slate-900">{pickText(phase.name, lang)}</h3>
        <p className="text-sm leading-relaxed text-slate-600">{pickText(phase.goal, lang)}</p>
      </header>

      {phase.roles?.length ? (
        <div className="space-y-2">
          {(["lead", "core", "support"] as const).map((level) =>
            byInvolvement(level).length ? (
              <div key={level} className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 shrink-0 text-xs text-slate-400">
                  {t(`process.involvement.${level}`)}
                </span>
                {byInvolvement(level).map((r) => (
                  <RoleChip key={r.role} {...r} />
                ))}
              </div>
            ) : null,
          )}
        </div>
      ) : null}

      {phase.deliverables?.length ? (
        <div className="space-y-1">
          <h4 className="text-xs font-semibold text-slate-500">{t("process.deliverables")}</h4>
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-700">
            {phase.deliverables.map((d) => (
              <li key={pickText(d, lang)}>{pickText(d, lang)}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {phase.gate ? (
        <div className="mt-auto space-y-1 rounded-lg bg-emerald-50 px-3 py-2">
          <h4 className="text-xs font-semibold text-emerald-800">
            {t("process.gate")}
            {phase.gate.decidedBy?.length
              ? t("process.decidedBy", {
                  names: phase.gate.decidedBy
                    .map((id) => pickText(rolesById.get(id)?.name, lang))
                    .join(", "),
                })
              : ""}
          </h4>
          <ul className="space-y-0.5 text-sm text-emerald-900">
            {phase.gate.criteria.map((c) => (
              <li key={pickText(c, lang)}>✓ {pickText(c, lang)}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  );
}

export function ProcessView() {
  const { t, lang } = useT();
  const { processId, setProcess } = useView();
  const process = processes.find((p) => p.id === processId);

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-6 py-3">
        {processes.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setProcess(p.id)}
            className={[
              "rounded-full px-3 py-1 text-sm",
              p.id === processId
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200",
            ].join(" ")}
          >
            {pickText(p.name, lang)}
          </button>
        ))}
      </div>

      {process ? (
        <div className="flex-1 overflow-auto bg-slate-50">
          <div className="space-y-2 px-6 pt-6">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-semibold text-slate-900">
                {pickText(process.name, lang)}
              </h2>
              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-700">
                {t(`process.style.${process.style}`)}
              </span>
            </div>
            <p className="max-w-3xl text-sm leading-relaxed text-slate-600">
              {pickText(process.summary, lang)}
            </p>
            <div className="grid max-w-3xl gap-4 pt-2 text-sm md:grid-cols-2">
              {process.bestFor?.length ? (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500">{t("process.bestFor")}</h3>
                  <ul className="list-disc pl-5 text-slate-700">
                    {process.bestFor.map((t) => (
                      <li key={pickText(t, lang)}>{pickText(t, lang)}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {process.tradeoffs?.length ? (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500">{t("process.tradeoffs")}</h3>
                  <ul className="list-disc pl-5 text-slate-700">
                    {process.tradeoffs.map((t) => (
                      <li key={pickText(t, lang)}>{pickText(t, lang)}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>
          <div className="flex items-stretch gap-3 overflow-x-auto px-6 py-6">
            {process.phases.map((phase, index) => (
              <div key={phase.id} className="flex items-stretch gap-3">
                <PhaseCard phase={phase} index={index} />
                {index < process.phases.length - 1 ? (
                  <span className="self-center text-xl text-slate-300" aria-hidden>
                    →
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
