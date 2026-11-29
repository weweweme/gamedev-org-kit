import {
  type Coverage,
  fitProcessToOrg,
  type NodeRef,
  type PhaseFit,
  type ProcessFit,
  phaseHeadcounts,
  pickText,
  type RoleFit,
  rolesForOrg,
} from "@gamedev-org-kit/core";
import type { Org, Phase, PhaseRole, Role } from "@gamedev-org-kit/schema";
import type { TFunction } from "i18next";
import { useMemo, useRef } from "react";
import { genreTemplates, orgs, processes, rolesById, sizeTemplates } from "../data";
import { disciplineColor } from "../disciplines";
import { useDocs } from "../docStore";
import { exportElement } from "../exportImage";
import { type Lang, useT } from "../i18n";
import { useCurrentProcess, useEditingProcess, useProcessDocs } from "../processDocStore";
import { useView } from "../store";
import { ExportMenu } from "./ExportMenu";
import { NoticeBanner } from "./NoticeBanner";
import { PhaseEditor, ProcessHeaderEditor } from "./PhaseEditor";
import { PhaseHeadcountChart } from "./PhaseHeadcountChart";
import { ProcessDocBar } from "./ProcessDocBar";
import { SourceList } from "./SourceList";

const coverageStyle: Record<Coverage, { chip: string; dot: string; text: string }> = {
  covered: {
    chip: "border-emerald-300 bg-emerald-50",
    dot: "bg-emerald-500",
    text: "text-emerald-700",
  },
  shared: { chip: "border-amber-300 bg-amber-50", dot: "bg-amber-500", text: "text-amber-700" },
  missing: { chip: "border-rose-300 bg-rose-50", dot: "bg-rose-500", text: "text-rose-700" },
};

type Roles = ReadonlyMap<string, Role>;

const roleName = (id: string, lang: Lang, roles: Roles = rolesById) =>
  pickText(roles.get(id)?.name, lang) || id;

/** Node names as shown in the chart (label override first), capped for tooltips. */
function nodeNames(refs: NodeRef[], lang: Lang, t: TFunction, roles: Roles, limit = 4): string {
  const names = [
    ...new Set(refs.map((r) => pickText(r.label, lang) || roleName(r.roleId, lang, roles))),
  ];
  const shown = names.slice(0, limit).join(", ");
  return names.length > limit
    ? `${shown} ${t("process.fit.more", { count: names.length - limit })}`
    : shown;
}

function fitDescription(fit: RoleFit, lang: Lang, t: TFunction, roles: Roles): string {
  if (fit.status === "covered") {
    const held = t("process.fit.heldBy", { names: nodeNames(fit.holders, lang, t, roles) });
    return fit.optionalOnly ? `${held} (${t("process.fit.optionalOnly")})` : held;
  }
  if (fit.status === "shared") {
    return t("process.fit.sharedBy", { names: nodeNames(fit.teammates, lang, t, roles) });
  }
  return t("process.fit.nobody");
}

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

function PhaseCard({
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

function OrgFitPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string | undefined) => void;
}) {
  const { t, lang } = useT();
  const docs = useDocs((s) => s.docs);
  const userDocs = Object.values(docs).sort((a, b) =>
    pickText(a.name, lang).localeCompare(pickText(b.name, lang)),
  );
  return (
    <label className="flex items-center gap-2 text-sm text-slate-600">
      {t("process.fit.applyOrg")}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value || undefined)}
        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800"
      >
        <option value="">{t("process.fit.none")}</option>
        <optgroup label={t("doc.sizeTemplates")}>
          {sizeTemplates.map((o) => (
            <option key={o.id} value={o.id}>
              {pickText(o.name, lang)}
            </option>
          ))}
        </optgroup>
        <optgroup label={t("doc.genreTemplates")}>
          {genreTemplates.map((o) => (
            <option key={o.id} value={o.id}>
              {pickText(o.name, lang)}
            </option>
          ))}
        </optgroup>
        {userDocs.length ? (
          <optgroup label={t("process.fit.myDocs")}>
            {userDocs.map((o) => (
              <option key={o.id} value={o.id}>
                {pickText(o.name, lang)}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>
    </label>
  );
}

function FitOverview({ org, fit }: { org: Org; fit: ProcessFit }) {
  const { t, lang } = useT();
  const selectRole = useView((s) => s.selectRole);
  const group = (status: "missing" | "shared", ids: string[]) =>
    ids.length ? (
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={["w-36 shrink-0 text-xs font-semibold", coverageStyle[status].text].join(" ")}
        >
          {t(status === "missing" ? "process.fit.missingRoles" : "process.fit.sharedRoles")}{" "}
          {ids.length}
        </span>
        {ids.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => selectRole(id)}
            className={[
              "rounded-full border px-2 py-0.5 text-xs text-slate-700 hover:border-slate-500",
              coverageStyle[status].chip,
            ].join(" ")}
          >
            {roleName(id, lang)}
          </button>
        ))}
      </div>
    ) : null;
  return (
    <section className="max-w-5xl space-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
      <h3 className="text-sm font-semibold text-slate-800">
        {t("process.fit.summaryTitle", { org: pickText(org.name, lang) })}
      </h3>
      {fit.missingRoles.length || fit.sharedRoles.length ? (
        <>
          {group("missing", fit.missingRoles)}
          {group("shared", fit.sharedRoles)}
        </>
      ) : (
        <p className="text-sm text-emerald-700">{t("process.fit.allCovered")}</p>
      )}
    </section>
  );
}

export function ProcessView() {
  const { t, lang } = useT();
  const { processId, setProcess, fitOrgId, setFitOrg } = useView();
  const docs = useDocs((s) => s.docs);
  const processDocs = useProcessDocs((s) => s.docs);
  const { process } = useCurrentProcess();
  const editing = useEditingProcess();
  const content = useRef<HTMLDivElement>(null);
  const myProcesses = Object.values(processDocs).sort((a, b) =>
    pickText(a.name, lang).localeCompare(pickText(b.name, lang)),
  );
  const pill = (p: { id: string; name: Record<string, string> }) => (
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
  );
  const fitOrg = fitOrgId ? (docs[fitOrgId] ?? orgs.find((o) => o.id === fitOrgId)) : undefined;
  const fitRoles = useMemo(() => rolesForOrg(fitOrg, rolesById), [fitOrg]);
  const fit = useMemo(
    () => (process && fitOrg ? fitProcessToOrg(process, fitOrg, fitRoles) : undefined),
    [process, fitOrg, fitRoles],
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-col gap-2 border-b border-slate-200 bg-white px-6 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {processes.map(pill)}
          {myProcesses.length ? (
            <>
              <span className="ml-2 text-xs text-slate-400">{t("processDoc.myProcesses")}</span>
              {myProcesses.map(pill)}
            </>
          ) : null}
          <div className="ml-auto">
            <OrgFitPicker value={fitOrg?.id ?? ""} onChange={setFitOrg} />
          </div>
        </div>
        <ProcessDocBar />
        <NoticeBanner />
      </div>

      {process ? (
        <div className="flex-1 overflow-auto bg-slate-50">
          <div ref={content} className="bg-slate-50">
            <div className="space-y-2 px-6 pt-6">
              {!editing ? (
                <div className="export-hide float-right">
                  <ExportMenu
                    onExport={async (format) => {
                      if (content.current) {
                        await exportElement(content.current, format, pickText(process.name, lang));
                      }
                    }}
                  />
                </div>
              ) : null}
              {editing ? <ProcessHeaderEditor process={process} /> : null}
              <div className={editing ? "hidden" : "flex items-center gap-2"}>
                <h2 className="text-xl font-semibold text-slate-900">
                  {pickText(process.name, lang)}
                </h2>
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-700">
                  {t(`process.style.${process.style}`)}
                </span>
              </div>
              <p
                className={editing ? "hidden" : "max-w-3xl text-sm leading-relaxed text-slate-600"}
              >
                {pickText(process.summary, lang)}
              </p>
              <div
                className={editing ? "hidden" : "grid max-w-3xl gap-4 pt-2 text-sm md:grid-cols-2"}
              >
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
                    <h3 className="text-xs font-semibold text-slate-500">
                      {t("process.tradeoffs")}
                    </h3>
                    <ul className="list-disc pl-5 text-slate-700">
                      {process.tradeoffs.map((t) => (
                        <li key={pickText(t, lang)}>{pickText(t, lang)}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
              {!editing && process.sources?.length ? (
                <details className="max-w-3xl text-xs text-slate-500">
                  <summary className="cursor-pointer select-none hover:text-slate-800">
                    {t("panel.sources")}
                  </summary>
                  <div className="mt-1">
                    <SourceList sources={process.sources} />
                  </div>
                </details>
              ) : null}
              <div className="space-y-3 pt-3">
                {fitOrg && fit ? (
                  <>
                    <FitOverview org={fitOrg} fit={fit} />
                    <PhaseHeadcountChart
                      process={process}
                      counts={phaseHeadcounts(fit, fitRoles)}
                    />
                  </>
                ) : (
                  <p className="text-xs text-slate-400">{t("process.fit.hint")}</p>
                )}
              </div>
            </div>
            <div className="flex items-stretch gap-3 overflow-x-auto px-6 py-6">
              {process.phases.map((phase, index) => (
                <div key={phase.id} className="flex items-stretch gap-3">
                  {editing ? (
                    <PhaseEditor process={process} phase={phase} index={index} />
                  ) : (
                    <PhaseCard
                      phase={phase}
                      index={index}
                      fit={fit?.phases[index]}
                      roles={fitRoles}
                    />
                  )}
                  {index < process.phases.length - 1 ? (
                    <span className="self-center text-xl text-slate-300" aria-hidden>
                      →
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
