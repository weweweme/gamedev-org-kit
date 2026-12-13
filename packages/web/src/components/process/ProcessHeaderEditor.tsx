import { pickText, updateProcess } from "@gamedev-org-kit/core";
import type { Process } from "@gamedev-org-kit/schema";
import { useT } from "../../i18n";
import { useProcessDocs } from "../../processDocStore";
import { Field, inputClass, required } from "../fields";
import { ImportPhasesPanel } from "./ImportPhasesPanel";

export function ProcessHeaderEditor({ process }: { process: Process }) {
  const { t, lang } = useT();
  const apply = useProcessDocs((s) => s.apply);
  const edit = (fn: (p: Process) => Process) => apply(process.id, fn);
  return (
    <div className="grid max-w-3xl gap-3 md:grid-cols-[1fr_12rem]">
      <Field label={t("processEditor.name")}>
        <input
          type="text"
          value={process.name[lang] ?? ""}
          placeholder={pickText(process.name, lang)}
          onChange={(e) =>
            edit((p) => updateProcess(p, { name: required(p.name, lang, e.target.value) }))
          }
          className={inputClass}
          aria-label={t("processEditor.name")}
        />
      </Field>
      <Field label={t("processEditor.style")}>
        <select
          value={process.style}
          onChange={(e) =>
            edit((p) => updateProcess(p, { style: e.target.value as Process["style"] }))
          }
          className={inputClass}
          aria-label={t("processEditor.style")}
        >
          {(["sequential", "iterative", "flow", "hybrid"] as const).map((style) => (
            <option key={style} value={style}>
              {t(`process.style.${style}`)}
            </option>
          ))}
        </select>
      </Field>
      <div className="md:col-span-2">
        <Field label={t("processEditor.summary")}>
          <textarea
            value={process.summary[lang] ?? ""}
            rows={2}
            placeholder={pickText(process.summary, lang)}
            onChange={(e) =>
              edit((p) => updateProcess(p, { summary: required(p.summary, lang, e.target.value) }))
            }
            className={inputClass}
            aria-label={t("processEditor.summary")}
          />
        </Field>
      </div>
      <label className="flex items-start gap-2 text-sm text-slate-700 md:col-span-2">
        <input
          type="checkbox"
          checked={process.concurrent ?? false}
          onChange={(e) => edit((p) => updateProcess(p, { concurrent: e.target.checked }))}
          className="mt-0.5"
        />
        <span>
          {t("processEditor.concurrent")}
          <span className="block text-xs text-slate-500">{t("processEditor.concurrentHint")}</span>
        </span>
      </label>
      <div className="md:col-span-2">
        <ImportPhasesPanel process={process} />
      </div>
    </div>
  );
}
