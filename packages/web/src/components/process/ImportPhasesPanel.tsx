import { importPhases, pickText } from "@gamedev-org-kit/core";
import type { Process } from "@gamedev-org-kit/schema";
import { useState } from "react";
import { processes } from "../../data";
import { useT } from "../../i18n";
import { useProcessDocs } from "../../processDocStore";
import { Field, inputClass } from "../fields";

/**
 * Mixes methods: copies phases from another process model into the one being edited, e.g.
 * stage-gate concept, then scrum sprints, then kanban after launch.
 */
export function ImportPhasesPanel({ process }: { process: Process }) {
  const { t, lang } = useT();
  const apply = useProcessDocs((s) => s.apply);
  const mine = Object.values(useProcessDocs((s) => s.docs)).filter((p) => p.id !== process.id);
  const sources = [...processes.filter((p) => p.id !== process.id), ...mine];
  const [open, setOpen] = useState(false);
  const [sourceId, setSourceId] = useState(sources[0]?.id ?? "");
  const source = sources.find((p) => p.id === sourceId);
  const [picked, setPicked] = useState<string[]>(source?.phases.map((p) => p.id) ?? []);
  const [merge, setMerge] = useState(source?.concurrent ?? false);
  const [after, setAfter] = useState("");

  const choose = (id: string) => {
    const next = sources.find((p) => p.id === id);
    setSourceId(id);
    setPicked(next?.phases.map((p) => p.id) ?? []);
    setMerge(next?.concurrent ?? false);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-md border border-dashed border-indigo-300 px-3 py-1.5 text-sm text-indigo-700 hover:bg-indigo-50"
      >
        {t("processEditor.import.open")}
      </button>
    );
  }

  return (
    <section
      aria-label={t("processEditor.import.title")}
      className="max-w-3xl space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4"
    >
      <div>
        <h3 className="text-sm font-semibold text-slate-800">{t("processEditor.import.title")}</h3>
        <p className="mt-0.5 text-xs text-slate-500">{t("processEditor.import.hint")}</p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t("processEditor.import.source")}>
          <select
            aria-label={t("processEditor.import.source")}
            value={sourceId}
            onChange={(e) => choose(e.target.value)}
            className={inputClass}
          >
            {sources.map((p) => (
              <option key={p.id} value={p.id}>
                {pickText(p.name, lang)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("processEditor.import.where")}>
          <select
            aria-label={t("processEditor.import.where")}
            value={after}
            onChange={(e) => setAfter(e.target.value)}
            className={inputClass}
          >
            <option value="">{t("processEditor.import.atEnd")}</option>
            {process.phases.map((phase) => (
              <option key={phase.id} value={phase.id}>
                {t("processEditor.import.after", { name: pickText(phase.name, lang) })}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <fieldset className="space-y-1">
        <legend className="mb-1 text-xs font-medium text-slate-600">
          {t("processEditor.import.phases")}
        </legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {source?.phases.map((phase) => (
            <label key={phase.id} className="flex items-center gap-1.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={picked.includes(phase.id)}
                onChange={(e) =>
                  setPicked((list) =>
                    e.target.checked ? [...list, phase.id] : list.filter((id) => id !== phase.id),
                  )
                }
              />
              {pickText(phase.name, lang)}
              {phase.repeats ? <span className="text-xs text-slate-500">↻</span> : null}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={merge}
          onChange={(e) => setMerge(e.target.checked)}
          className="mt-0.5"
        />
        <span>
          {t("processEditor.import.merge", { name: pickText(source?.name, lang) })}
          <span className="block text-xs text-slate-500">
            {source?.concurrent
              ? t("processEditor.import.mergeConcurrent")
              : t("processEditor.import.mergeHint")}
          </span>
        </span>
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={!source || picked.length === 0}
          onClick={() => {
            if (!source) return;
            apply(process.id, (p) =>
              importPhases(p, source, picked, { merge, ...(after ? { after } : {}) }),
            );
            setOpen(false);
          }}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
        >
          {t("processEditor.import.submit", { count: merge ? 1 : picked.length })}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-md border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
        >
          {t("plan.new.cancel")}
        </button>
      </div>
    </section>
  );
}
