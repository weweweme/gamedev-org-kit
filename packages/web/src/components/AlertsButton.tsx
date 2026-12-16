import { pickText } from "@gamedev-org-kit/core";
import type { TFunction } from "i18next";
import { useEffect, useRef, useState } from "react";
import { dismissAlerts, type PlanAlertItem, usePlanAlerts } from "../alerts";
import { useT } from "../i18n";
import { usePlans } from "../planStore";
import { useView } from "../store";
import { formatMoneyShort, formatMonth } from "./plan/money";
import { useResultView } from "./plan/planView";

/** One alert as a sentence. */
export function alertText(item: PlanAlertItem, t: TFunction, lang: "ko" | "en"): string {
  const { alert } = item;
  const text = alertMessage(item, t, lang);
  return "openTasks" in alert && alert.openTasks
    ? `${text} ${t("alerts.openTasks", { count: alert.openTasks })}`
    : text;
}

function alertMessage(item: PlanAlertItem, t: TFunction, lang: "ko" | "en"): string {
  const { alert, process, plan } = item;
  const phase = (id: string) => pickText(process.phases.find((p) => p.id === id)?.name, lang) || id;
  const money = (n: number) => formatMoneyShort(n, plan.currency ?? "KRW", lang);
  switch (alert.kind) {
    case "overdue":
      return t("alerts.overdue", {
        phase: phase(alert.phase),
        date: alert.plannedEnd,
        count: alert.days,
      });
    case "launch-later":
      return t("alerts.launchLater", { date: alert.projectedEnd, count: alert.days });
    case "over-budget":
      return t("alerts.overBudget", { amount: money(alert.amount), percent: alert.percent });
    case "runs-out":
      return t("alerts.runsOut", { amount: money(-alert.balance) });
    case "spending-missing":
      return t("alerts.spendingMissing", { month: formatMonth(alert.month) });
    case "phase-ending":
      return alert.days <= 0
        ? t("alerts.phaseEndsToday", { phase: phase(alert.phase) })
        : t("alerts.phaseEnding", { phase: phase(alert.phase), count: alert.days });
    case "tasks-late":
      return t("alerts.tasksLate", { phase: phase(alert.phase), count: alert.count });
  }
}

export const alertTone = (item: PlanAlertItem) =>
  item.alert.kind === "phase-ending" || item.alert.kind === "spending-missing"
    ? "bg-slate-400"
    : item.alert.kind === "runs-out" || item.alert.kind === "overdue"
      ? "bg-red-500"
      : "bg-amber-500";

/** Opens a plan's progress view. */
export function showPlanProgress(planId: string): void {
  usePlans.getState().open(planId);
  useResultView.setState({ view: "progress" });
  useView.getState().setTab("plan");
}

/** Header button with the number of unread alerts and their list. */
export function AlertsButton() {
  const { t, lang } = useT();
  const { all, unread } = usePlanAlerts();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  if (!all.length) return null;
  const unreadKeys = new Set(unread.map((item) => item.key));
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={t("alerts.button", { count: unread.length })}
        onClick={() => setOpen(!open)}
        className="relative flex items-center gap-1 rounded-md px-2 py-1 text-sm text-slate-600 hover:bg-slate-100"
      >
        <span aria-hidden>{t("alerts.title")}</span>
        {unread.length ? (
          <span className="rounded-full bg-red-500 px-1.5 text-xs font-medium text-white">
            {unread.length}
          </span>
        ) : null}
      </button>
      {open ? (
        <section
          aria-label={t("alerts.title")}
          className="fixed inset-x-2 bottom-2 z-30 max-h-[75vh] space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 text-sm shadow-lg sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:mt-1 sm:w-96"
        >
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-slate-900">{t("alerts.title")}</h3>
            {unread.length ? (
              <button
                type="button"
                onClick={() => dismissAlerts(unread.map((item) => item.key))}
                className="ml-auto rounded-md px-2 py-0.5 text-xs text-slate-500 hover:bg-slate-100"
              >
                {t("alerts.markRead")}
              </button>
            ) : null}
          </div>
          <ul className="divide-y divide-slate-100">
            {all.map((item) => (
              <li key={item.key} className="flex items-start gap-2 py-2">
                <span
                  aria-hidden
                  className={`mt-1.5 size-2 shrink-0 rounded-full ${unreadKeys.has(item.key) ? alertTone(item) : "bg-slate-200"}`}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-500">
                    {pickText(item.plan.name, lang) || item.plan.id}
                  </p>
                  <p className={unreadKeys.has(item.key) ? "text-slate-900" : "text-slate-500"}>
                    {alertText(item, t, lang)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    dismissAlerts([item.key]);
                    showPlanProgress(item.plan.id);
                    setOpen(false);
                  }}
                  className="shrink-0 rounded-md border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-100"
                >
                  {t("alerts.show")}
                </button>
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-500">{t("alerts.explain")}</p>
        </section>
      ) : null}
    </div>
  );
}
