import { checkProcess, parseProcessYaml, pickText, serializeProcess } from "@gamedev-org-kit/core";
import type { Process } from "@gamedev-org-kit/schema";
import { fileOpen, fileSave } from "browser-fs-access";
import { create } from "zustand";
import { processes, roles } from "./data";
import { uniqueDocId } from "./docStore";
import { describeIssues, isAbort, uiLocale } from "./files";
import i18n from "./i18n";
import { clearProcessHistory, useProcessDocs } from "./processDocStore";
import { useView } from "./store";

/** Saving and opening process models as YAML files, like files.ts for org charts. */

const options = {
  extensions: [".yaml", ".yml"],
  mimeTypes: ["text/yaml", "application/x-yaml", "text/plain"],
  get description() {
    return i18n.t("files.processDescription");
  },
};

const handles = new Map<string, FileSystemFileHandle>();

interface SavedState {
  saved: Record<string, Process>;
  markSaved: (process: Process) => void;
}
export const useSavedProcesses = create<SavedState>((set) => ({
  saved: {},
  markSaved: (process) => set(({ saved }) => ({ saved: { ...saved, [process.id]: process } })),
}));

export const useProcessHasUnsavedChanges = (id: string) =>
  useSavedProcesses((s) => s.saved[id]) !== useProcessDocs((s) => s.docs[id]);

export async function saveProcess(process: Process, { saveAs = false } = {}): Promise<void> {
  const { setNotice } = useView.getState();
  const { schemaIssues, referenceIssues } = checkProcess(process, roles, uiLocale());
  const problems = describeIssues(schemaIssues, referenceIssues);
  if (problems.length > 0) {
    setNotice({
      kind: "warning",
      title: i18n.t("files.precheck", { count: problems.length }),
      details: problems,
    });
    if (!window.confirm(i18n.t("files.confirmSaveWithProblems", { count: problems.length })))
      return;
  }
  const blob = new Blob([serializeProcess(process)], { type: "text/yaml" });
  try {
    const existing = saveAs ? null : (handles.get(process.id) ?? null);
    const handle = await fileSave(blob, { ...options, fileName: `${process.id}.yaml` }, existing);
    if (handle) handles.set(process.id, handle);
    useSavedProcesses.getState().markSaved(process);
    setNotice({
      kind: "success",
      title: handle
        ? i18n.t("files.savedTo", { name: handle.name })
        : i18n.t("files.downloaded", { name: `${process.id}.yaml` }),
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

export async function openProcessFile(): Promise<void> {
  const { setNotice, setProcess, setProcessMode } = useView.getState();
  let file: Awaited<ReturnType<typeof fileOpen>>;
  try {
    file = await fileOpen(options);
  } catch (e) {
    if (!isAbort(e)) {
      setNotice({ kind: "error", title: i18n.t("files.openFailed"), details: [String(e)] });
    }
    return;
  }
  const result = parseProcessYaml(await file.text(), roles, uiLocale());
  if (!result.ok) {
    setNotice({
      kind: "error",
      title: i18n.t("files.notProcessFile", { name: file.name }),
      details: result.error ? [result.error] : describeIssues(result.schemaIssues, []),
    });
    return;
  }
  let process = result.process;
  const { docs, put } = useProcessDocs.getState();
  const isTemplateId = processes.some((p) => p.id === process.id);
  const existing = docs[process.id];
  const replace =
    existing !== undefined &&
    window.confirm(
      i18n.t("files.confirmReplaceProcess", {
        name: pickText(existing.name, uiLocale()) || existing.id,
        id: process.id,
      }),
    );
  if (isTemplateId || (existing && !replace)) {
    const id = uniqueDocId(process.id, [...processes.map((p) => p.id), ...Object.keys(docs)]);
    process = { ...process, id };
  } else if (file.handle) {
    handles.set(process.id, file.handle);
  }
  put(process);
  clearProcessHistory();
  useSavedProcesses.getState().markSaved(process);
  setProcess(process.id);
  setProcessMode("view");
  setNotice(
    result.referenceIssues.length > 0
      ? {
          kind: "warning",
          title: i18n.t("files.openedWithUnknownRoles", { name: file.name }),
          details: describeIssues([], result.referenceIssues),
        }
      : { kind: "success", title: i18n.t("files.opened", { name: file.name }) },
  );
}
