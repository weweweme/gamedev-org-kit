import { fitProcessToOrg, phaseHeadcounts, pickText, rolesForOrg } from "@gamedev-org-kit/core";
import { useMemo, useRef } from "react";
import { orgs, processes, rolesById } from "../../data";
import { useDocs } from "../../docStore";
import { exportElement } from "../../exportImage";
import { useT } from "../../i18n";
import { useCurrentProcess, useEditingProcess, useProcessDocs } from "../../processDocStore";
import { useView } from "../../store";
import { ExportMenu } from "../ExportMenu";
import { NoticeBanner } from "../NoticeBanner";
import { SourceList } from "../SourceList";
import { FitOverview } from "./FitOverview";
import { OrgFitPicker } from "./OrgFitPicker";
import { PhaseCard } from "./PhaseCard";
import { PhaseEditor } from "./PhaseEditor";
import { PhaseHeadcountChart } from "./PhaseHeadcountChart";
import { ProcessDocBar } from "./ProcessDocBar";
import { ProcessHeaderEditor } from "./ProcessHeaderEditor";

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
      <div className="flex flex-col gap-2 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          {processes.map(pill)}
          {myProcesses.length ? (
            <>
              <span className="ml-2 text-xs text-slate-400">{t("processDoc.myProcesses")}</span>
              {myProcesses.map(pill)}
            </>
          ) : null}
          <div className="min-w-0 max-w-full sm:ml-auto">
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
