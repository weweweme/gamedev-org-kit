import { type PhaseFit, pickText, type RoleFit } from "@gamedev-org-kit/core";
import type { Phase, PhaseRole } from "@gamedev-org-kit/schema";
import { rolesById } from "../../data";
import { disciplineColor } from "../../disciplines";
import { useT } from "../../i18n";
import { useView } from "../../store";
import { coverageStyle, fitDescription, type Roles, roleName } from "./fit";

function RoleChip({
  role: id,
  involvement,
  fit,
  roles,
}: PhaseRole & { fit: RoleFit | undefined; roles: Roles }) {
  const { t, lang } = useT();
  const selectRole = useView((s) => s.selectRole);
  const role = rolesById.get(id);
  const color = disciplineColor(role?.discipline);
  const title = [
    t(`process.involvement.${involvement}`),
    fit ? `${t(`process.fit.${fit.status}`)} — ${fitDescription(fit, lang, t, roles)}` : null,
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <button
      type="button"
      onClick={() => selectRole(id)}
      className={[
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs hover:border-slate-500",
        involvement === "lead" ? "font-semibold" : "",
        involvement === "support" ? "border-dashed text-slate-500" : "text-slate-700",
        fit ? coverageStyle[fit.status].chip : "",
        fit?.optionalOnly ? "opacity-70" : "",
      ].join(" ")}
      style={{ borderColor: involvement === "lead" && !fit ? color : undefined }}
      title={title}
    >
      <span
        className={["h-2 w-2 rounded-full", fit ? coverageStyle[fit.status].dot : ""].join(" ")}
        style={fit ? undefined : { backgroundColor: color }}
      />
      {roleName(id, lang)}
    </button>
  );
}

function FitSummary({ fit }: { fit: PhaseFit }) {
  const { t } = useT();
  const { counts } = fit;
  if (counts.total === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
      <span className="text-slate-500">{t("process.fit.needed", { count: counts.total })}</span>
      {(["covered", "shared", "missing"] as const).map((status) => (
        <span
          key={status}
          className={["inline-flex items-center gap-1", coverageStyle[status].text].join(" ")}
        >
          <span className={["h-2 w-2 rounded-full", coverageStyle[status].dot].join(" ")} />
          {t(`process.fit.${status}`)} {counts[status]}
        </span>
      ))}
    </div>
  );
}

export function PhaseCard({
  phase,
  index,
  fit,
  roles,
}: {
  phase: Phase;
  index: number;
  fit: PhaseFit | undefined;
  roles: Roles;
}) {
  const { t, lang } = useT();
  const byInvolvement = (level: PhaseRole["involvement"]) =>
    (phase.roles ?? []).filter((r) => r.involvement === level);
  const fitOf = (roleId: string) => fit?.roles.find((r) => r.roleId === roleId);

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

      {fit ? <FitSummary fit={fit} /> : null}

      {phase.roles?.length ? (
        <div className="space-y-2">
          {(["lead", "core", "support"] as const).map((level) =>
            byInvolvement(level).length ? (
              <div key={level} className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 shrink-0 text-xs text-slate-400">
                  {t(`process.involvement.${level}`)}
                </span>
                {byInvolvement(level).map((r) => (
                  <RoleChip key={r.role} {...r} fit={fitOf(r.role)} roles={roles} />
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
