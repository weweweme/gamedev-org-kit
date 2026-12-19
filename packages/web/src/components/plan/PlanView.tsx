import { addMonths, computePlan, createPlan, pickText, planHasCosts } from "@gamedev-org-kit/core";
import { useMemo, useState } from "react";
import { orgs, processes } from "../../data";
import { uniqueDocId, useDocs } from "../../docStore";
import { useT } from "../../i18n";
import { liveToken } from "../../live";
import {
  clearPlanHistory,
  redoPlan,
  undoPlan,
  useCanRedoPlan,
  useCanUndoPlan,
  useCurrentPlan,
  usePlans,
} from "../../planStore";
import { useProcessDocs } from "../../processDocStore";
import { useView } from "../../store";
import { Field, inputClass } from "../fields";
import { NoticeBanner } from "../NoticeBanner";
import { ComparePanel } from "./ComparePanel";
import { DraftForm } from "./DraftForm";
import { PLAN_RESULTS_ID, PlanActions } from "./PlanActions";
import { BalanceChart, SpendChart } from "./PlanCharts";
import { OrgSelect, PlanInputs, ProcessSelect } from "./PlanInputs";
import { PlanProgress } from "./PlanProgress";
import {
  HiringTable,
  MonthTable,
  PhaseCostTable,
  PlanIssues,
  PlanTiles,
  ScheduleTable,
} from "./PlanSummary";
import { useResultView } from "./planView";
import { usePlanSources } from "./resolve";
import { WhatIfPanel } from "./WhatIfPanel";

const buttonClass =
  "whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40";

const thisMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
};

/** Form for a new plan: which chart, which process, when it starts. */
function NewPlanForm({ onCancel }: { onCancel: (() => void) | undefined }) {
  const { t, lang } = useT();
  const view = useView();
  const put = usePlans((s) => s.put);
  const planIds = Object.keys(usePlans((s) => s.docs));
  const orgDocs = useDocs((s) => s.docs);
  const processDocs = useProcessDocs((s) => s.docs);
  const [name, setName] = useState(t("plan.new.defaultName"));
  const [orgId, setOrgId] = useState(view.orgId);
  const [processId, setProcessId] = useState(view.processId);
  const [start, setStart] = useState(addMonths(thisMonth(), 1));
  const [mode, setMode] = useState<"draft" | "manual">("draft");

  const create = () => {
    const org = orgDocs[orgId] ?? orgs.find((o) => o.id === orgId);
    const process = processDocs[processId] ?? processes.find((p) => p.id === processId);
    if (!org || !process) return;
    put(
      createPlan({
        id: uniqueDocId("my-plan", planIds),
        name: { [lang]: name || t("plan.new.defaultName") },
        org,
        process,
        start,
      }),
    );
    clearPlanHistory();
    onCancel?.();
  };

  return (
    <div className="mx-auto max-w-lg space-y-4 px-6 py-10">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{t("plan.new.title")}</h2>
        <p className="mt-1 text-sm text-slate-500">{t("plan.new.hint")}</p>
      </div>
      <div className="flex rounded-lg bg-slate-100 p-0.5 text-sm" role="tablist">
        {(["draft", "manual"] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={mode === option}
            onClick={() => setMode(option)}
            className={[
              "flex-1 rounded-md px-3 py-1",
              mode === option ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600",
            ].join(" ")}
          >
            {t(`plan.new.${option}`)}
          </button>
        ))}
      </div>
      {mode === "draft" ? (
        <DraftForm onDone={() => onCancel?.()} />
      ) : (
        <>
          <Field label={t("plan.basics.name")}>
            <input
              aria-label={t("plan.basics.name")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={t("plan.basics.org")}>
            <OrgSelect label={t("plan.basics.org")} value={orgId} onChange={setOrgId} />
          </Field>
          <Field label={t("plan.basics.process")}>
            <ProcessSelect
              label={t("plan.basics.process")}
              value={processId}
              onChange={setProcessId}
            />
          </Field>
          <Field label={t("plan.basics.start")}>
            <input
              type="month"
              aria-label={t("plan.basics.start")}
              value={start}
              onChange={(e) => e.target.value && setStart(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={create}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
            >
              {t("plan.new.create")}
            </button>
            {onCancel ? (
              <button type="button" onClick={onCancel} className={buttonClass}>
                {t("plan.new.cancel")}
              </button>
            ) : null}
          </div>
        </>
      )}
      <p className="text-xs text-slate-500">{t("plan.new.privacy")}</p>
    </div>
  );
}

/** The Plan tab: one project's schedule, costs, and runway. */
export function PlanView() {
  const { t, lang } = useT();
  const docs = usePlans((s) => s.docs);
  const open = usePlans((s) => s.open);
  const remove = usePlans((s) => s.remove);
  const plan = useCurrentPlan();
  const [creating, setCreating] = useState(false);
  const resultView = useResultView((s) => s.view);
  const setResultView = (view: "plan" | "progress" | "whatIf") => useResultView.setState({ view });
  // A live share link without costs shows the schedule only, not money that reads as zero.
  const hideCosts = Boolean(liveToken) && plan !== undefined && !planHasCosts(plan);
  const [comparing, setComparing] = useState(false);
  // On a phone the less used buttons fold behind "More".
  const [more, setMore] = useState(false);
  const secondary = more ? "" : "hidden sm:inline-flex";
  const put = usePlans((s) => s.put);
  const canUndo = useCanUndoPlan();
  const canRedo = useCanRedoPlan();
  const { org, process, roles } = usePlanSources(plan);
  const result = useMemo(
    () => (plan && org && process ? computePlan(plan, org, process, roles) : undefined),
    [plan, org, process, roles],
  );
  const plans = Object.values(docs);

  if (creating || !plan)
    return <NewPlanForm onCancel={plan ? () => setCreating(false) : undefined} />;

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-5 py-2 text-sm">
        <select
          aria-label={t("plan.bar.select")}
          value={plan.id}
          onChange={(e) => open(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
        >
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {pickText(p.name, lang)}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => setCreating(true)} className={buttonClass}>
          {t("plan.bar.new")}
        </button>
        <button
          type="button"
          onClick={() => {
            const suffix = t("plan.bar.copySuffix");
            put({
              ...structuredClone(plan),
              id: uniqueDocId(`${plan.id}-copy`, Object.keys(docs)),
              name: Object.fromEntries(
                Object.entries(plan.name).map(([code, text]) => [code, `${text} (${suffix})`]),
              ),
            });
          }}
          className={`${buttonClass} ${secondary}`}
        >
          {t("plan.bar.copy")}
        </button>
        <button
          type="button"
          aria-pressed={comparing}
          onClick={() => setComparing(!comparing)}
          className={`${buttonClass} ${secondary} ${comparing ? "bg-slate-900 text-white hover:bg-slate-700" : ""}`}
        >
          {t("plan.bar.compare")}
        </button>
        <span className="mx-1 hidden h-5 w-px bg-slate-200 sm:inline" aria-hidden />
        <button type="button" onClick={undoPlan} disabled={!canUndo} className={buttonClass}>
          {t("doc.undo")}
        </button>
        <button type="button" onClick={redoPlan} disabled={!canRedo} className={buttonClass}>
          {t("doc.redo")}
        </button>
        <button
          type="button"
          aria-expanded={more}
          onClick={() => setMore(!more)}
          className={`${buttonClass} sm:hidden`}
        >
          {more ? t("plan.bar.less") : t("plan.bar.more")}
        </button>
        <div
          className={`${more ? "flex" : "hidden"} w-full flex-wrap items-center gap-2 sm:ml-auto sm:flex sm:w-auto`}
        >
          <PlanActions plan={plan} org={org} process={process} roles={roles} result={result} />
          <button
            type="button"
            onClick={() => {
              if (window.confirm(t("doc.confirmDelete", { name: pickText(plan.name, lang) })))
                remove(plan.id);
            }}
            className={`${buttonClass} text-red-600`}
          >
            {t("plan.bar.delete")}
          </button>
        </div>
      </div>
      <NoticeBanner />
      {/* Side by side with their own scrolling on wide screens; one page that scrolls on a phone. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <aside className="border-slate-200 lg:w-[400px] lg:shrink-0 lg:overflow-y-auto lg:border-r">
          <PlanInputs
            plan={plan}
            org={org}
            process={process}
            roles={roles}
            result={result}
            hideCosts={hideCosts}
          />
        </aside>
        <section
          id={PLAN_RESULTS_ID}
          className="min-w-0 flex-1 space-y-4 bg-slate-50 p-4 sm:p-5 lg:overflow-y-auto"
        >
          {comparing ? (
            <ComparePanel plan={plan} onClose={() => setComparing(false)} />
          ) : !org || !process ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {t("plan.missingSource")}
            </p>
          ) : result?.months.length ? (
            <>
              <fieldset className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
                <legend className="sr-only">{t("progress.view")}</legend>
                {(hideCosts
                  ? (["plan", "progress"] as const)
                  : (["plan", "progress", "whatIf"] as const)
                ).map((view) => (
                  <button
                    key={view}
                    type="button"
                    aria-pressed={resultView === view}
                    onClick={() => setResultView(view)}
                    className={`rounded-md px-3 py-1 ${resultView === view ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
                  >
                    {t(`progress.views.${view}`)}
                  </button>
                ))}
              </fieldset>
              {resultView === "whatIf" && !hideCosts ? (
                <WhatIfPanel
                  plan={plan}
                  org={org}
                  process={process}
                  roles={roles}
                  result={result}
                />
              ) : resultView === "progress" ? (
                <PlanProgress
                  plan={plan}
                  process={process}
                  org={org}
                  roles={roles}
                  result={result}
                  hideCosts={hideCosts}
                />
              ) : hideCosts ? (
                <ScheduleTable result={result} process={process} />
              ) : (
                <>
                  <PlanTiles result={result} />
                  <PlanIssues issues={result.issues} org={org} process={process} roles={roles} />
                  <BalanceChart result={result} process={process} />
                  <SpendChart result={result} process={process} />
                  <div className="grid gap-4 2xl:grid-cols-2">
                    <PhaseCostTable result={result} process={process} />
                    <HiringTable result={result} org={org} roles={roles} />
                  </div>
                  <MonthTable result={result} />
                </>
              )}
            </>
          ) : (
            <p className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
              {t("plan.empty")}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
