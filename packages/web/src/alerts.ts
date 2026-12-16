import {
  alertKey,
  comparePlanProgress,
  computePlan,
  type PlanAlert,
  planAlerts,
  rolesForOrg,
} from "@gamedev-org-kit/core";
import type { Plan, Process } from "@gamedev-org-kit/schema";
import { useMemo, useSyncExternalStore } from "react";
import { localToday } from "./components/plan/planView";
import { orgs, processes, rolesById } from "./data";
import { useDocs } from "./docStore";
import { usePlans } from "./planStore";
import { useProcessDocs } from "./processDocStore";
import { perWorkspace } from "./workspace";

/**
 * Alerts for the plans in this workspace that are being tracked, worked out in the browser when the
 * app opens or a plan changes. Dismissing one hides it until it says something new (alertKey).
 */

const DISMISSED = perWorkspace("gamedev-org-kit:dismissed-alerts");

export interface PlanAlertItem {
  key: string;
  plan: Plan;
  process: Process;
  alert: PlanAlert;
}

let dismissed: Set<string> = (() => {
  try {
    return new Set(JSON.parse(localStorage.getItem(DISMISSED) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
})();
const listeners = new Set<() => void>();

export function dismissAlerts(keys: string[]): void {
  dismissed = new Set([...dismissed, ...keys]);
  try {
    localStorage.setItem(DISMISSED, JSON.stringify([...dismissed]));
  } catch {
    // Without storage a dismissal lasts until the page closes.
  }
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Every alert of every tracked plan, and which of them are still unread. */
export function usePlanAlerts(today = localToday()): {
  all: PlanAlertItem[];
  unread: PlanAlertItem[];
} {
  const plans = usePlans((s) => s.docs);
  const orgDocs = useDocs((s) => s.docs);
  const processDocs = useProcessDocs((s) => s.docs);
  const seen = useSyncExternalStore(subscribe, () => dismissed);
  const all = useMemo(() => {
    const items: PlanAlertItem[] = [];
    for (const plan of Object.values(plans)) {
      if (!plan.progress) continue;
      const org = orgDocs[plan.org] ?? orgs.find((o) => o.id === plan.org);
      const process = processDocs[plan.process] ?? processes.find((p) => p.id === plan.process);
      if (!org || !process) continue;
      const result = computePlan(plan, org, process, rolesForOrg(org, rolesById));
      for (const alert of planAlerts(comparePlanProgress(plan, result, today)))
        items.push({ key: alertKey(plan.id, alert), plan, process, alert });
    }
    return items;
  }, [plans, orgDocs, processDocs, today]);
  return { all, unread: all.filter((item) => !seen.has(item.key)) };
}
