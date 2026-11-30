import {
  addPhase,
  movePhase,
  pickText,
  removePhase,
  setPhaseRole,
  updatePhase,
  updateProcess,
} from "@gamedev-org-kit/core";
import type { LocalizedText, Phase, PhaseRole, Process } from "@gamedev-org-kit/schema";
import { type ReactNode, useEffect, useState } from "react";
import { rolesById } from "../data";
import { disciplineColor } from "../disciplines";
import { type Lang, useT } from "../i18n";
import { useProcessDocs } from "../processDocStore";
import { RolePicker } from "./RolePicker";

const inputClass =
  "w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-slate-400 focus:outline-none";
const LEVELS: PhaseRole["involvement"][] = ["lead", "core", "support"];

/** Sets one language of a localized text, keeping the others. */
const withText = (text: LocalizedText | undefined, lang: Lang, value: string): LocalizedText => {
  const next: LocalizedText = { ...text };
  if (value) next[lang] = value;
  else delete next[lang];
  return next;
};

/** Required text: never leaves the field without any language. */
const required = (text: LocalizedText, lang: Lang, value: string): LocalizedText => {
  const next = withText(text, lang, value);
  return Object.keys(next).length ? next : { [lang]: value };
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <span className="text-xs font-semibold text-slate-500">{label}</span>
      {children}
    </div>
  );
}

/**
 * One item per line in the current language. Line i keeps item i's other languages.
 * Commits on blur so typing Enter does not drop the new empty line.
 */
function LinesField({
  label,
  items,
  lang,
  onCommit,
}: {
  label: string;
  items: LocalizedText[] | undefined;
  lang: Lang;
  onCommit: (items: LocalizedText[]) => void;
}) {
  const shown = (items ?? []).map((item) => pickText(item, lang)).join("\n");
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  return (
    <Field label={label}>
      <textarea
        value={draft}
        rows={Math.max(2, draft.split("\n").length)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft === shown) return;
          const lines = draft.split("\n").map((line) => line.trim());
          // A cleared line removes the whole item, other languages included; otherwise the
          // English text would linger and show up again as the line's fallback.
          onCommit(lines.flatMap((line, i) => (line ? [withText(items?.[i], lang, line)] : [])));
        }}
        className={inputClass}
        aria-label={label}
      />
    </Field>
  );
}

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
    </div>
  );
}

export function PhaseEditor({
  process,
  phase,
  index,
}: {
  process: Process;
  phase: Phase;
  index: number;
}) {
  const { t, lang } = useT();
  const apply = useProcessDocs((s) => s.apply);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string>();
  const edit = (fn: (p: Process) => Process) => {
    try {
      setError(undefined);
      apply(process.id, fn);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const roles = phase.roles ?? [];
  const deciders = new Set(phase.gate?.decidedBy ?? []);
  const iconButton =
    "rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30";

  return (
    <article className="flex w-80 shrink-0 flex-col gap-3 rounded-xl border border-indigo-200 bg-white p-4 shadow-sm">
      <header className="flex items-center gap-1">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white">
          {index + 1}
        </span>
        <button
          type="button"
          onClick={() => edit((p) => movePhase(p, phase.id, -1))}
          disabled={index === 0}
          className={`${iconButton} ml-auto`}
          aria-label={t("processEditor.moveLeft")}
          title={t("processEditor.moveLeft")}
        >
          ←
        </button>
        <button
          type="button"
          onClick={() => edit((p) => movePhase(p, phase.id, 1))}
          disabled={index === process.phases.length - 1}
          className={iconButton}
          aria-label={t("processEditor.moveRight")}
          title={t("processEditor.moveRight")}
        >
          →
        </button>
        <button
          type="button"
          onClick={() => {
            if (
              window.confirm(t("processEditor.confirmDelete", { name: pickText(phase.name, lang) }))
            ) {
              edit((p) => removePhase(p, phase.id));
            }
          }}
          disabled={process.phases.length <= 1}
          className={`${iconButton} text-red-600 hover:bg-red-50 hover:text-red-700`}
          aria-label={t("processEditor.deletePhase")}
          title={t("processEditor.deletePhase")}
        >
          ✕
        </button>
      </header>

      <Field label={t("processEditor.phaseName")}>
        <input
          type="text"
          value={phase.name[lang] ?? ""}
          placeholder={pickText(phase.name, lang)}
          onChange={(e) =>
            edit((p) =>
              updatePhase(p, phase.id, { name: required(phase.name, lang, e.target.value) }),
            )
          }
          className={inputClass}
          aria-label={t("processEditor.phaseName")}
        />
      </Field>
      <Field label={t("processEditor.goal")}>
        <textarea
          value={phase.goal[lang] ?? ""}
          rows={2}
          placeholder={pickText(phase.goal, lang)}
          onChange={(e) =>
            edit((p) =>
              updatePhase(p, phase.id, { goal: required(phase.goal, lang, e.target.value) }),
            )
          }
          className={inputClass}
          aria-label={t("processEditor.goal")}
        />
      </Field>
      <div className="grid grid-cols-[1fr_auto] items-end gap-3">
        <Field label={t("processEditor.duration")}>
          <input
            type="text"
            value={phase.typicalDuration?.[lang] ?? ""}
            placeholder={t("processEditor.durationPlaceholder")}
            onChange={(e) =>
              edit((p) =>
                updatePhase(p, phase.id, {
                  typicalDuration: withText(phase.typicalDuration, lang, e.target.value),
                }),
              )
            }
            className={inputClass}
            aria-label={t("processEditor.duration")}
          />
        </Field>
        <label className="flex items-center gap-1.5 pb-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={phase.repeats ?? false}
            onChange={(e) => edit((p) => updatePhase(p, phase.id, { repeats: e.target.checked }))}
          />
          {t("processEditor.repeats")}
        </label>
      </div>

      <Field label={t("processEditor.roles")}>
        <ul className="space-y-1">
          {roles.map(({ role: roleId, involvement }) => {
            const role = rolesById.get(roleId);
            return (
              <li key={roleId} className="flex items-center gap-1.5 text-sm">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: disciplineColor(role?.discipline) }}
                />
                <span className="min-w-0 flex-1 truncate">
                  {pickText(role?.name, lang) || roleId}
                </span>
                <select
                  value={involvement}
                  onChange={(e) =>
                    edit((p) =>
                      setPhaseRole(p, phase.id, roleId, e.target.value as PhaseRole["involvement"]),
                    )
                  }
                  className="rounded border border-slate-200 bg-white px-1 py-0.5 text-xs"
                  aria-label={t("processEditor.involvementFor", {
                    name: pickText(role?.name, lang),
                  })}
                >
                  {LEVELS.map((level) => (
                    <option key={level} value={level}>
                      {t(`process.involvement.${level}`)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => edit((p) => setPhaseRole(p, phase.id, roleId, null))}
                  className={iconButton}
                  aria-label={t("processEditor.removeRole", { name: pickText(role?.name, lang) })}
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
        {picking ? (
          <RolePicker
            libraryOnly
            onCancel={() => setPicking(false)}
            onPick={(roleId) => {
              edit((p) => setPhaseRole(p, phase.id, roleId, "core"));
              setPicking(false);
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="mt-1 rounded-md border border-dashed border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
          >
            {t("processEditor.addRole")}
          </button>
        )}
      </Field>

      <LinesField
        label={t("processEditor.deliverables")}
        items={phase.deliverables}
        lang={lang}
        onCommit={(items) => edit((p) => updatePhase(p, phase.id, { deliverables: items }))}
      />

      <div className="space-y-2 rounded-lg bg-emerald-50 p-3">
        <LinesField
          label={t("processEditor.gate")}
          items={phase.gate?.criteria}
          lang={lang}
          onCommit={(items) => edit((p) => updatePhase(p, phase.id, { gateCriteria: items }))}
        />
        {phase.gate && roles.length ? (
          <Field label={t("processEditor.decidedBy")}>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {roles.map(({ role: roleId }) => (
                <label key={roleId} className="flex items-center gap-1 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={deciders.has(roleId)}
                    onChange={(e) => {
                      const next = new Set(deciders);
                      if (e.target.checked) next.add(roleId);
                      else next.delete(roleId);
                      edit((p) =>
                        updatePhase(p, phase.id, {
                          gateDecidedBy: roles.map((r) => r.role).filter((id) => next.has(id)),
                        }),
                      );
                    }}
                  />
                  {pickText(rolesById.get(roleId)?.name, lang) || roleId}
                </label>
              ))}
            </div>
          </Field>
        ) : null}
      </div>

      <button
        type="button"
        onClick={() =>
          edit(
            (p) =>
              addPhase(p, phase.id, {
                name: { [lang]: t("processEditor.newPhase") },
                goal: { [lang]: t("processEditor.newGoal") },
              }).process,
          )
        }
        className="mt-auto rounded-md border border-dashed border-indigo-300 px-2 py-1.5 text-sm text-indigo-700 hover:bg-indigo-50"
      >
        {t("processEditor.addPhaseAfter")}
      </button>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </article>
  );
}
