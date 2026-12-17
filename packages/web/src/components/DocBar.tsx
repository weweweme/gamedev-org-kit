import { copyOrg, createBlankOrg, pickText } from "@gamedev-org-kit/core";
import { contributeTitle, exportOrgContribution } from "../contribute";
import { useCurrentOrg } from "../currentOrg";
import { defaultOrg, genreTemplates, orgs, sizeTemplates } from "../data";
import {
  clearHistory,
  redo,
  undo,
  uniqueDocId,
  useCanRedo,
  useCanUndo,
  useDocs,
} from "../docStore";
import { openOrgFile, saveOrg, useHasUnsavedChanges } from "../files";
import { useT } from "../i18n";
import { useView } from "../store";
import { ShareButton } from "./ShareButton";

const buttonClass =
  "whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40";

/** Chart picker and document actions: start from a template, new chart, edit mode, undo/redo. */
export function DocBar() {
  const { t, lang } = useT();
  const { orgId, mode, setOrg, setMode } = useView();
  const docs = useDocs((s) => s.docs);
  const put = useDocs((s) => s.put);
  const removeDoc = useDocs((s) => s.remove);
  const { org, editable } = useCurrentOrg();
  const canUndo = useCanUndo();
  const canRedo = useCanRedo();
  const unsaved = useHasUnsavedChanges(orgId);

  const takenIds = [...orgs.map((o) => o.id), ...Object.keys(docs)];

  const startFromTemplate = () => {
    if (!org) return;
    const id = uniqueDocId("my-team", takenIds);
    put(copyOrg(org, id, { [lang]: t("doc.copyName", { name: pickText(org.name, lang) }) }));
    // Undo starts from the new chart; undoing past its creation would make it vanish.
    clearHistory();
    setOrg(id);
    setMode("edit");
  };

  const startBlank = () => {
    const id = uniqueDocId("my-team", takenIds);
    put(createBlankOrg(id, { [lang]: t("doc.blankName") }));
    clearHistory();
    setOrg(id);
    setMode("edit");
  };

  const deleteDoc = () => {
    if (!org || !editable) return;
    if (!window.confirm(t("doc.confirmDelete", { name: pickText(org.name, lang) }))) return;
    removeDoc(org.id);
    setOrg(defaultOrg?.id ?? "");
    setMode("view");
  };

  const userDocs = Object.values(docs).sort((a, b) =>
    pickText(a.name, lang).localeCompare(pickText(b.name, lang)),
  );
  const editing = mode === "edit" && editable;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={orgId}
        onChange={(e) => setOrg(e.target.value)}
        aria-label={t("doc.chartPicker")}
        className="max-w-72 rounded-md border border-slate-200 bg-white px-2 py-1 font-medium text-slate-800"
      >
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
        {userDocs.length > 0 ? (
          <optgroup label={t("doc.myCharts")}>
            {userDocs.map((o) => (
              <option key={o.id} value={o.id}>
                {pickText(o.name, lang)}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>

      {editable ? (
        <fieldset className="inline-flex rounded-lg bg-slate-100 p-0.5">
          <legend className="sr-only">{t("doc.mode")}</legend>
          {(["view", "edit"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={[
                "rounded-md px-3 py-1",
                mode === m ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600",
              ].join(" ")}
            >
              {m === "view" ? t("doc.view") : t("doc.edit")}
            </button>
          ))}
        </fieldset>
      ) : (
        <>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
            {t("doc.readOnlyTemplate")}
          </span>
          <button
            type="button"
            onClick={startFromTemplate}
            className="rounded-md bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-700"
          >
            {t("doc.startFromTemplate")}
          </button>
        </>
      )}

      {editing ? (
        <>
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            className={buttonClass}
            title="Ctrl+Z"
          >
            {t("doc.undo")}
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            className={buttonClass}
            title="Ctrl+Shift+Z"
          >
            {t("doc.redo")}
          </button>
        </>
      ) : null}

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {editable && unsaved ? (
          <span className="text-xs text-amber-700" title={t("doc.unsavedHint")}>
            {t("doc.unsaved")}
          </span>
        ) : null}
        {org && editable ? (
          <>
            <ShareButton org={org} />
            <button
              type="button"
              onClick={() => exportOrgContribution(org)}
              title={contributeTitle(org.name, lang)}
              className="rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-100"
            >
              {t("contribute.button")}
            </button>
            <button
              type="button"
              onClick={() => void saveOrg(org)}
              className="rounded-md bg-slate-900 px-2.5 py-1 font-medium text-white hover:bg-slate-700"
              title="Ctrl+S"
            >
              {t("doc.save")}
            </button>
            <button
              type="button"
              onClick={() => void saveOrg(org, { saveAs: true })}
              className={buttonClass}
            >
              {t("doc.saveAs")}
            </button>
          </>
        ) : org ? (
          <button
            type="button"
            onClick={() => void saveOrg(org, { saveAs: true })}
            className={buttonClass}
          >
            {t("doc.exportYaml")}
          </button>
        ) : null}
        <button type="button" onClick={() => void openOrgFile()} className={buttonClass}>
          {t("doc.open")}
        </button>
        <button type="button" onClick={startBlank} className={buttonClass}>
          {t("doc.newBlank")}
        </button>
        {editable ? (
          <button
            type="button"
            onClick={deleteDoc}
            className="rounded-md px-2.5 py-1 text-red-600 hover:bg-red-50"
          >
            {t("common.delete")}
          </button>
        ) : null}
      </div>
    </div>
  );
}
