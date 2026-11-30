import { copyProcess, pickText } from "@gamedev-org-kit/core";
import type { Process } from "@gamedev-org-kit/schema";
import { contributeTitle, exportProcessContribution } from "../../contribute";
import { processes } from "../../data";
import { uniqueDocId } from "../../docStore";
import { useT } from "../../i18n";
import {
  clearProcessHistory,
  redoProcess,
  undoProcess,
  useCanRedoProcess,
  useCanUndoProcess,
  useCurrentProcess,
  useProcessDocs,
} from "../../processDocStore";
import { openProcessFile, saveProcess, useProcessHasUnsavedChanges } from "../../processFiles";
import { useView } from "../../store";

const buttonClass =
  "rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40";

/** Process document actions: start from a template, view/edit, undo/redo, files, delete. */
export function ProcessDocBar() {
  const { t, lang } = useT();
  const { processMode, setProcess, setProcessMode } = useView();
  const docs = useProcessDocs((s) => s.docs);
  const put = useProcessDocs((s) => s.put);
  const removeDoc = useProcessDocs((s) => s.remove);
  const { process, editable } = useCurrentProcess();
  const canUndo = useCanUndoProcess();
  const canRedo = useCanRedoProcess();
  const unsaved = useProcessHasUnsavedChanges(process?.id ?? "");
  const takenIds = [...processes.map((p) => p.id), ...Object.keys(docs)];
  const editing = processMode === "edit" && editable;

  const start = (from: Process | undefined) => {
    const id = uniqueDocId("my-process", takenIds);
    const blank: Process = {
      schemaVersion: 1,
      id,
      name: { [lang]: t("processDoc.blankName") },
      summary: { [lang]: t("processDoc.blankSummary") },
      style: "sequential",
      phases: [
        {
          id: "phase",
          name: { [lang]: t("processEditor.newPhase") },
          goal: { [lang]: t("processEditor.newGoal") },
        },
      ],
    };
    put(
      from
        ? copyProcess(from, id, {
            [lang]: t("processDoc.copyName", { name: pickText(from.name, lang) }),
          })
        : blank,
    );
    // Undo starts from the new process; undoing past its creation would make it vanish.
    clearProcessHistory();
    setProcess(id);
    setProcessMode("edit");
  };

  const remove = () => {
    if (!process || !editable) return;
    if (!window.confirm(t("doc.confirmDelete", { name: pickText(process.name, lang) }))) return;
    removeDoc(process.id);
    setProcess(processes.find((p) => p.id === "milestone")?.id ?? processes[0]?.id ?? "");
    setProcessMode("view");
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {editable ? (
        <fieldset className="inline-flex rounded-lg bg-slate-100 p-0.5">
          <legend className="sr-only">{t("doc.mode")}</legend>
          {(["view", "edit"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setProcessMode(m)}
              className={[
                "rounded-md px-3 py-1",
                processMode === m
                  ? "bg-white font-medium text-slate-900 shadow-sm"
                  : "text-slate-600",
              ].join(" ")}
            >
              {m === "view" ? t("doc.view") : t("doc.edit")}
            </button>
          ))}
        </fieldset>
      ) : process ? (
        <>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
            {t("doc.readOnlyTemplate")}
          </span>
          <button
            type="button"
            onClick={() => start(process)}
            className="rounded-md bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-700"
          >
            {t("processDoc.startFromTemplate")}
          </button>
        </>
      ) : null}

      {editing ? (
        <>
          <button
            type="button"
            onClick={undoProcess}
            disabled={!canUndo}
            className={buttonClass}
            title="Ctrl+Z"
          >
            {t("doc.undo")}
          </button>
          <button
            type="button"
            onClick={redoProcess}
            disabled={!canRedo}
            className={buttonClass}
            title="Ctrl+Shift+Z"
          >
            {t("doc.redo")}
          </button>
        </>
      ) : null}

      <div className="ml-auto flex items-center gap-2">
        {editable && unsaved ? (
          <span className="text-xs text-amber-700" title={t("doc.unsavedHint")}>
            {t("doc.unsaved")}
          </span>
        ) : null}
        {process && editable ? (
          <>
            <button
              type="button"
              onClick={() => void saveProcess(process)}
              className="rounded-md bg-slate-900 px-2.5 py-1 font-medium text-white hover:bg-slate-700"
              title="Ctrl+S"
            >
              {t("doc.save")}
            </button>
            <button
              type="button"
              onClick={() => void saveProcess(process, { saveAs: true })}
              className={buttonClass}
            >
              {t("doc.saveAs")}
            </button>
            <button
              type="button"
              onClick={() => exportProcessContribution(process)}
              title={contributeTitle(process.name, lang)}
              className={buttonClass}
            >
              {t("contribute.button")}
            </button>
          </>
        ) : process ? (
          <button
            type="button"
            onClick={() => void saveProcess(process, { saveAs: true })}
            className={buttonClass}
          >
            {t("doc.exportYaml")}
          </button>
        ) : null}
        <button type="button" onClick={() => void openProcessFile()} className={buttonClass}>
          {t("doc.open")}
        </button>
        <button type="button" onClick={() => start(undefined)} className={buttonClass}>
          {t("processDoc.newBlank")}
        </button>
        {editable ? (
          <button
            type="button"
            onClick={remove}
            className="rounded-md px-2.5 py-1 text-red-600 hover:bg-red-50"
          >
            {t("common.delete")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
