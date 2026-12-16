import {
  type PlanLabels,
  type PlanResult,
  pickText,
  planHasCosts,
  planTasks,
  planToCsv,
  planToMarkdown,
  type TaskLabels,
  tasksToIcs,
  tasksToJiraCsv,
  tasksToNotionCsv,
} from "@gamedev-org-kit/core";
import type { Org, OrgNode, Plan, Process, Role } from "@gamedev-org-kit/schema";
import type { TFunction } from "i18next";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { downloadBlob, exportElement, fileBase } from "../../exportImage";
import { type Lang, useT } from "../../i18n";
import { createPlanShareUrl, openPlanFile, savePlan } from "../../planFiles";
import { useView } from "../../store";
import { formatMoney, formatMonth } from "./money";
import { phaseLengthLabel } from "./PhaseDurationField";
import { nodeName } from "./resolve";

const buttonClass =
  "whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40";

/** Element id of the results column, captured for the image export. */
export const PLAN_RESULTS_ID = "plan-results";

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return { open, setOpen, ref };
}

function MenuItem({ title, hint, onClick }: { title: string; hint: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="block w-full rounded-md px-3 py-2 text-left hover:bg-slate-100"
    >
      <span className="font-medium text-slate-800">{title}</span>
      <span className="block text-xs text-slate-500">{hint}</span>
    </button>
  );
}

function Popover({ children, width = "w-64" }: { children: ReactNode; width?: string }) {
  return (
    <div
      className={`absolute right-0 z-20 mt-1 ${width} rounded-lg border border-slate-200 bg-white p-1 text-sm shadow-lg`}
    >
      {children}
    </div>
  );
}

/** Names and texts for CSV / Markdown, in the UI language. */
function reportLabels(
  t: TFunction,
  lang: Lang,
  currency: string,
  org: Org,
  process: Process,
  roles: ReadonlyMap<string, Role>,
): PlanLabels {
  const nodes = new Map<string, OrgNode>();
  const walk = (list: OrgNode[]) => {
    for (const node of list) {
      nodes.set(node.id, node);
      walk(node.children ?? []);
    }
  };
  walk(org.nodes);
  const key = (k: string) => t(`plan.report.${k}`);
  return {
    phase: (id) => pickText(process.phases.find((p) => p.id === id)?.name, lang) || id,
    node: (id) => nodeName(nodes.get(id), roles, lang) || id,
    money: (n) => formatMoney(n, currency, lang),
    month: (m) => formatMonth(m),
    months: (count) => t("plan.tiles.months", { count }),
    phaseLength: (phase) => phaseLengthLabel(t, phase),
    text: {
      month: key("month"),
      phase: key("phase"),
      people: key("people"),
      staff: t("plan.chart.staff"),
      contracts: t("plan.chart.contracts"),
      fixed: t("plan.chart.fixed"),
      spend: key("spend"),
      income: t("plan.chart.income"),
      balance: t("plan.chart.balance"),
      summary: key("summary"),
      period: key("period"),
      total: t("plan.tiles.total"),
      monthly: t("plan.tiles.monthly"),
      funding: t("plan.funding.title"),
      fundsLeft: key("fundsLeft"),
      runsOut: key("runsOut"),
      phases: t("plan.table.phaseTitle"),
      cost: t("plan.table.cost"),
      share: t("plan.table.share"),
      hiring: t("plan.table.hiringTitle"),
      position: t("plan.table.who"),
      starts: t("plan.table.from"),
      optional: t("plan.table.optional"),
      orgAndProcess: key("orgAndProcess"),
    },
  };
}

/** Plan bar actions: open and save the file, export, share a link. */
export function PlanActions({
  plan,
  org,
  process,
  roles,
  result,
}: {
  plan: Plan;
  org: Org | undefined;
  process: Process | undefined;
  roles: ReadonlyMap<string, Role>;
  result: PlanResult | undefined;
}) {
  const { t, lang } = useT();
  const setNotice = useView((s) => s.setNotice);
  const exportMenu = usePopover();
  const share = usePopover();
  const [includeCosts, setIncludeCosts] = useState(false);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const name = fileBase(pickText(plan.name, lang) || plan.id);
  const hasCosts = planHasCosts(plan);

  useEffect(() => {
    if (!share.open) return;
    let cancelled = false;
    setCopied(false);
    createPlanShareUrl(plan, { includeCosts: includeCosts && hasCosts }).then((next) => {
      if (!cancelled) setUrl(next);
    });
    return () => {
      cancelled = true;
    };
  }, [share.open, plan, includeCosts, hasCosts]);

  const ready = result?.months.length && org && process ? { result, org, process } : undefined;
  const labels = ready
    ? reportLabels(t, lang, ready.result.currency, ready.org, ready.process, roles)
    : undefined;

  const taskLabels = (o: Org, p: Process): TaskLabels => {
    const base = reportLabels(t, lang, plan.currency ?? "KRW", o, p, roles);
    return {
      phase: base.phase,
      node: base.node,
      role: (id) => pickText(roles.get(id)?.name, lang) || id,
      pick: (text) => pickText(text, lang),
      text: (key, values) => t(`plan.tasks.${key}`, { ...values }),
      money: base.money,
    };
  };

  const exportTasks = (kind: "notion" | "jira" | "ics") => {
    exportMenu.setOpen(false);
    if (!ready) return;
    const tasks = planTasks(
      plan,
      ready.result,
      ready.org,
      ready.process,
      taskLabels(ready.org, ready.process),
    );
    if (kind === "ics") {
      const stamp = `${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
      const text = tasksToIcs(tasks, {
        calendar: pickText(plan.name, lang) || plan.id,
        uidBase: plan.id,
        stamp,
      });
      downloadBlob(new Blob([text], { type: "text/calendar" }), `${name}.ics`);
      return;
    }
    const text =
      kind === "notion"
        ? tasksToNotionCsv(tasks, {
            name: t("plan.tasks.head.name"),
            type: t("plan.tasks.head.type"),
            start: t("plan.tasks.head.start"),
            end: t("plan.tasks.head.end"),
            phase: t("plan.tasks.head.phase"),
            roles: t("plan.tasks.head.roles"),
            owner: t("plan.tasks.head.owner"),
            status: t("plan.tasks.head.status"),
            notes: t("plan.tasks.head.notes"),
            ...Object.fromEntries(
              (["phase", "sprint", "deliverable", "work", "gate", "hire", "contract"] as const).map(
                (k) => [`kind.${k}`, t(`plan.tasks.kind.${k}`)],
              ),
            ),
            ...Object.fromEntries(
              (["todo", "doing", "done"] as const).map((s) => [
                `status.${s}`,
                t(`progress.tasks.status.${s}`),
              ]),
            ),
          })
        : tasksToJiraCsv(tasks);
    downloadBlob(
      new Blob([`\uFEFF${text}`], { type: "text/csv" }),
      `${name}-${kind === "notion" ? "notion" : "jira"}.csv`,
    );
  };

  const exportAs = async (kind: "png" | "csv" | "md") => {
    exportMenu.setOpen(false);
    if (!ready || !labels) return;
    try {
      if (kind === "png") {
        const element = document.getElementById(PLAN_RESULTS_ID);
        if (element) await exportElement(element, "png", name);
      } else if (kind === "csv") {
        // A BOM makes Excel read Korean text as UTF-8.
        const text = `﻿${planToCsv(ready.result, labels)}`;
        downloadBlob(new Blob([text], { type: "text/csv" }), `${name}.csv`);
      } else {
        const text = planToMarkdown(plan, ready.result, {
          ...labels,
          title: pickText(plan.name, lang) || plan.id,
          orgName: pickText(ready.org.name, lang),
          processName: pickText(ready.process.name, lang),
        });
        downloadBlob(new Blob([text], { type: "text/markdown" }), `${name}.md`);
      }
    } catch (e) {
      setNotice({
        kind: "error",
        title: t("export.failed"),
        details: [e instanceof Error ? e.message : String(e)],
      });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => void openPlanFile()} className={buttonClass}>
        {t("plan.files.open")}
      </button>
      <button type="button" onClick={() => void savePlan(plan)} className={buttonClass}>
        {t("plan.files.save")}
      </button>
      <div className="relative" ref={exportMenu.ref}>
        <button
          type="button"
          disabled={!ready}
          onClick={() => exportMenu.setOpen(!exportMenu.open)}
          aria-expanded={exportMenu.open}
          className={buttonClass}
        >
          {t("plan.export.button")}
        </button>
        {exportMenu.open ? (
          <Popover>
            <MenuItem
              title="PNG"
              hint={t("plan.export.pngHint")}
              onClick={() => void exportAs("png")}
            />
            <MenuItem
              title="CSV"
              hint={t("plan.export.csvHint")}
              onClick={() => void exportAs("csv")}
            />
            <MenuItem
              title={t("plan.export.markdown")}
              hint={t("plan.export.markdownHint")}
              onClick={() => void exportAs("md")}
            />
            <div className="my-1 border-t border-slate-100 px-3 pt-2 text-xs font-medium text-slate-500">
              {t("plan.tasks.menu")}
            </div>
            <MenuItem
              title={t("plan.tasks.notion")}
              hint={t("plan.tasks.notionHint")}
              onClick={() => exportTasks("notion")}
            />
            <MenuItem
              title={t("plan.tasks.jira")}
              hint={t("plan.tasks.jiraHint")}
              onClick={() => exportTasks("jira")}
            />
            <MenuItem
              title={t("plan.tasks.ics")}
              hint={t("plan.tasks.icsHint")}
              onClick={() => exportTasks("ics")}
            />
          </Popover>
        ) : null}
      </div>
      <div className="relative" ref={share.ref}>
        <button
          type="button"
          onClick={() => share.setOpen(!share.open)}
          aria-expanded={share.open}
          className={buttonClass}
        >
          {t("share.button")}
        </button>
        {share.open ? (
          <Popover width="w-96">
            <div className="space-y-3 p-3">
              <p className="leading-relaxed text-slate-600">{t("plan.share.explain")}</p>
              {hasCosts ? (
                <label className="flex items-start gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    checked={includeCosts}
                    onChange={(e) => setIncludeCosts(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    {t("plan.share.includeCosts")}
                    <span className="block text-xs text-slate-500">
                      {t("plan.share.includeCostsHint")}
                    </span>
                  </span>
                </label>
              ) : null}
              <input
                type="text"
                readOnly
                value={url}
                aria-label={t("plan.share.link")}
                onFocus={(e) => e.target.select()}
                className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-600"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(url);
                    setCopied(true);
                  } catch {
                    setCopied(false);
                  }
                }}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
              >
                {copied ? t("share.copied") : t("share.copy")}
              </button>
            </div>
          </Popover>
        ) : null}
      </div>
    </div>
  );
}
