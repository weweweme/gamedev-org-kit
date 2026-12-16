import {
  bundlePlan,
  checkOrg,
  checkPlan,
  checkProcess,
  decodeShare,
  encodeShareData,
  PLAN_SHARE_PARAM,
  type PlanBundle,
  parsePlanYaml,
  pickText,
  planHasCosts,
  serializePlan,
  shareTokenFromHash,
} from "@gamedev-org-kit/core";
import type { Org, Plan, Process } from "@gamedev-org-kit/schema";
import { fileOpen, fileSave } from "browser-fs-access";
import { orgs, processes, roles } from "./data";
import { clearHistory, uniqueDocId, useDocs } from "./docStore";
import { describeIssues, isAbort, uiLocale } from "./files";
import i18n from "./i18n";
import { clearPlanHistory, usePlans } from "./planStore";
import { clearProcessHistory, useProcessDocs } from "./processDocStore";
import { useView } from "./store";

/** Plan files (YAML) and plan share links (#plan=...), like files.ts for org charts. */

const options = {
  extensions: [".yaml", ".yml"],
  mimeTypes: ["text/yaml", "application/x-yaml", "text/plain"],
  get description() {
    return i18n.t("files.planDescription");
  },
};

const handles = new Map<string, FileSystemFileHandle>();

export async function savePlan(plan: Plan, { saveAs = false } = {}): Promise<void> {
  const { setNotice } = useView.getState();
  const blob = new Blob([serializePlan(plan)], { type: "text/yaml" });
  try {
    const existing = saveAs ? null : (handles.get(plan.id) ?? null);
    const handle = await fileSave(blob, { ...options, fileName: `${plan.id}.yaml` }, existing);
    if (handle) handles.set(plan.id, handle);
    setNotice({
      kind: "success",
      title: handle
        ? i18n.t("files.savedTo", { name: handle.name })
        : i18n.t("files.downloaded", { name: `${plan.id}.yaml` }),
      details: [i18n.t("plan.files.sourcesNote")],
    });
  } catch (e) {
    if (isAbort(e)) return;
    setNotice({
      kind: "error",
      title: i18n.t("files.saveFailed"),
      details: [e instanceof Error ? e.message : String(e)],
    });
  }
}

/** Adds a plan as one of the user's plans; an id clash with a different plan loads as a copy. */
function addPlan(plan: Plan): Plan {
  const { docs, put } = usePlans.getState();
  const existing = docs[plan.id];
  if (existing && JSON.stringify(existing) === JSON.stringify(plan)) {
    usePlans.getState().open(plan.id);
    return plan;
  }
  const next = existing ? { ...plan, id: uniqueDocId(plan.id, Object.keys(docs)) } : plan;
  put(next);
  clearPlanHistory();
  return next;
}

export async function openPlanFile(): Promise<void> {
  const { setNotice } = useView.getState();
  let file: Awaited<ReturnType<typeof fileOpen>>;
  try {
    file = await fileOpen(options);
  } catch (e) {
    if (!isAbort(e)) {
      setNotice({ kind: "error", title: i18n.t("files.openFailed"), details: [String(e)] });
    }
    return;
  }
  const result = parsePlanYaml(await file.text(), uiLocale());
  if (!result.ok) {
    setNotice({
      kind: "error",
      title: i18n.t("plan.files.notPlanFile", { name: file.name }),
      details: result.error ? [result.error] : describeIssues(result.schemaIssues, []),
    });
    return;
  }
  const plan = addPlan(result.plan);
  if (file.handle && plan.id === result.plan.id) handles.set(plan.id, file.handle);
  setNotice({ kind: "success", title: i18n.t("files.opened", { name: file.name }) });
}

/** The user's own chart or process (not a template) travels inside the link. */
export async function createPlanShareUrl(
  plan: Plan,
  { includeCosts }: { includeCosts: boolean },
): Promise<string> {
  const org = useDocs.getState().docs[plan.org];
  const process = useProcessDocs.getState().docs[plan.process];
  const bundle = bundlePlan(plan, {
    ...(org ? { org } : {}),
    ...(process ? { process } : {}),
    includeCosts,
  });
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#${PLAN_SHARE_PARAM}=${await encodeShareData(bundle)}`;
}

/** Puts a shared doc among the user's docs: same content reuses it, an id clash gets a new id. */
function adopt<T extends { id: string }>(
  doc: T,
  docs: Record<string, T>,
  templateIds: string[],
  put: (doc: T) => void,
): string {
  const existing = docs[doc.id];
  if (existing && JSON.stringify(existing) === JSON.stringify(doc)) return doc.id;
  const id =
    existing || templateIds.includes(doc.id)
      ? uniqueDocId(doc.id, [...templateIds, ...Object.keys(docs)])
      : doc.id;
  put({ ...doc, id });
  return id;
}

/** Opens a plan from a share link (#plan=...), with the chart and process it carries. */
export async function importSharedPlanFromLocation(): Promise<void> {
  const token = shareTokenFromHash(window.location.hash, PLAN_SHARE_PARAM);
  if (!token) return;
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  const { setNotice, setTab } = useView.getState();
  const broken = (details?: string[]) =>
    setNotice({ kind: "error", title: i18n.t("share.broken"), ...(details ? { details } : {}) });

  let data: PlanBundle;
  try {
    data = (await decodeShare(token)) as PlanBundle;
  } catch {
    broken();
    return;
  }
  const planIssues = checkPlan(data?.plan, uiLocale());
  const orgIssues = data?.org ? checkOrg(data.org, roles, uiLocale()).schemaIssues : [];
  const processIssues = data?.process
    ? checkProcess(data.process, roles, uiLocale()).schemaIssues
    : [];
  const issues = [...planIssues, ...orgIssues, ...processIssues];
  if (!data?.plan || issues.length) {
    broken(describeIssues(issues, []));
    return;
  }

  let plan = data.plan;
  if (data.org) {
    const { docs, put } = useDocs.getState();
    const orgId = adopt<Org>(
      data.org,
      docs,
      orgs.map((o) => o.id),
      put,
    );
    clearHistory();
    plan = { ...plan, org: orgId };
  }
  if (data.process) {
    const { docs, put } = useProcessDocs.getState();
    const processId = adopt<Process>(
      data.process,
      docs,
      processes.map((p) => p.id),
      put,
    );
    clearProcessHistory();
    plan = { ...plan, process: processId };
  }
  plan = addPlan(plan);
  setTab("plan");
  setNotice({
    kind: "success",
    title: i18n.t("plan.share.imported", { name: pickText(plan.name, uiLocale()) || plan.id }),
    // Shared without costs: say why the money reads as zero, so nobody takes it as the real figure.
    ...(planHasCosts(plan) ? {} : { details: [i18n.t("plan.share.importedNoCosts")] }),
  });
}
