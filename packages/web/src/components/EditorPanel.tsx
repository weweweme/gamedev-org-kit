import {
  addNode,
  allNodeIds,
  findNode,
  moveNode,
  pickText,
  removeNode,
  reorderNode,
  subtreeIds,
  updateNode,
} from "@gamedev-org-kit/core";
import type { LocalizedText, Org } from "@gamedev-org-kit/schema";
import { type ReactNode, useState } from "react";
import { rolesById } from "../data";
import { disciplineColor, disciplineLabel } from "../disciplines";
import { useDocs } from "../docStore";
import { type Lang, useT } from "../i18n";
import { useView } from "../store";
import { RolePicker } from "./RolePicker";

/** Sets one language of a localized text; returns null when no language is left. */
const withText = (
  text: LocalizedText | undefined,
  lang: Lang,
  value: string,
): LocalizedText | null => {
  const next: LocalizedText = { ...text };
  if (value) next[lang] = value;
  else delete next[lang];
  return Object.keys(next).length > 0 ? next : null;
};

const nodeName = (org: Org, nodeId: string, lang: Lang) => {
  const node = findNode(org, nodeId)?.node;
  if (!node) return nodeId;
  return pickText(node.label, lang) || pickText(rolesById.get(node.role)?.name, lang) || node.role;
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="block space-y-1">
      <span className="text-xs font-semibold text-slate-500">{label}</span>
      {children}
    </div>
  );
}

const inputClass =
  "w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-slate-400 focus:outline-none";

function NodeEditor({ org, nodeId }: { org: Org; nodeId: string }) {
  const { t, lang } = useT();
  const apply = useDocs((s) => s.apply);
  const { selectRole, collapsed, setCollapsed } = useView();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string>();

  const located = findNode(org, nodeId);
  if (!located) return null;
  const { node, parent, siblings, index } = located;
  const role = rolesById.get(node.role);

  const edit = (fn: (current: Org) => Org) => {
    try {
      setError(undefined);
      apply(org.id, fn);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const blocked = subtreeIds(org, nodeId);
  const parentOptions = allNodeIds(org).filter((id) => !blocked.has(id));
  const isLastRoot = parent === null && org.nodes.length === 1;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <span
            className="rounded-full px-2 py-0.5 text-xs font-medium text-white"
            style={{ backgroundColor: disciplineColor(role?.discipline) }}
          >
            {disciplineLabel(role?.discipline)}
          </span>
          <span className="text-xs text-slate-400">{node.id}</span>
        </div>
        <h3 className="text-lg font-semibold text-slate-900">{nodeName(org, nodeId, lang)}</h3>
        <p className="text-sm text-slate-600">{pickText(role?.summary, lang)}</p>
      </div>

      <Field label={t("editor.role")}>
        <select
          value={node.role}
          onChange={(e) => edit((o) => updateNode(o, nodeId, { role: e.target.value }))}
          className={inputClass}
          aria-label={t("editor.role")}
        >
          {[...rolesById.values()].map((r) => (
            <option key={r.id} value={r.id}>
              {pickText(r.name, lang)}
              {r.isGroup ? ` (${t("common.team")})` : ""}
            </option>
          ))}
        </select>
      </Field>

      <Field label={t("editor.displayName")}>
        <input
          type="text"
          value={node.label?.[lang] ?? ""}
          placeholder={pickText(role?.name, lang)}
          onChange={(e) =>
            edit((o) =>
              updateNode(o, nodeId, {
                label: withText(node.label, lang, e.target.value),
              }),
            )
          }
          className={inputClass}
          aria-label={t("editor.displayNameLabel")}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label={t("editor.level")}>
          <select
            value={node.level}
            onChange={(e) =>
              edit((o) => updateNode(o, nodeId, { level: e.target.value as "simple" | "detailed" }))
            }
            className={inputClass}
            aria-label={t("editor.level")}
          >
            <option value="simple">{t("editor.levelSimple")}</option>
            <option value="detailed">{t("editor.levelDetailed")}</option>
          </select>
        </Field>
        <Field label={t("editor.headcount")}>
          <input
            type="number"
            min={0}
            value={node.headcount ?? ""}
            onChange={(e) =>
              edit((o) =>
                updateNode(o, nodeId, {
                  headcount: e.target.value === "" ? null : Number(e.target.value),
                }),
              )
            }
            className={inputClass}
            aria-label={t("editor.headcount")}
          />
        </Field>
      </div>

      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={node.optional ?? false}
          onChange={(e) => edit((o) => updateNode(o, nodeId, { optional: e.target.checked }))}
        />
        {t("editor.optional")}
      </label>

      <Field label={t("editor.notes")}>
        <textarea
          value={node.notes?.[lang] ?? ""}
          rows={2}
          onChange={(e) =>
            edit((o) =>
              updateNode(o, nodeId, {
                notes: withText(node.notes, lang, e.target.value),
              }),
            )
          }
          className={inputClass}
          aria-label={t("editor.notes")}
        />
      </Field>

      <Field label={t("editor.parent")}>
        <select
          value={parent?.id ?? ""}
          onChange={(e) => edit((o) => moveNode(o, nodeId, e.target.value || null))}
          className={inputClass}
          aria-label={t("editor.parent")}
        >
          <option value="">{t("editor.topLevel")}</option>
          {parentOptions.map((id) => (
            <option key={id} value={id}>
              {nodeName(org, id, lang)}
            </option>
          ))}
        </select>
      </Field>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => edit((o) => reorderNode(o, nodeId, -1))}
          className="rounded-md border border-slate-200 px-2.5 py-1 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40"
        >
          {t("editor.moveUp")}
        </button>
        <button
          type="button"
          disabled={index === siblings.length - 1}
          onClick={() => edit((o) => reorderNode(o, nodeId, 1))}
          className="rounded-md border border-slate-200 px-2.5 py-1 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40"
        >
          {t("editor.moveDown")}
        </button>
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="rounded-md bg-slate-900 px-2.5 py-1 text-sm font-medium text-white hover:bg-slate-700"
        >
          {t("editor.addChild")}
        </button>
        <button
          type="button"
          disabled={isLastRoot}
          title={isLastRoot ? t("editor.lastRoot") : undefined}
          onClick={() => {
            const count = subtreeIds(org, nodeId).size;
            const message =
              count > 1
                ? t("editor.confirmDeleteWithChildren", {
                    name: nodeName(org, nodeId, lang),
                    count: count - 1,
                  })
                : t("editor.confirmDelete", { name: nodeName(org, nodeId, lang) });
            if (!window.confirm(message)) return;
            edit((o) => removeNode(o, nodeId));
            selectRole(undefined);
          }}
          className="ml-auto rounded-md px-2.5 py-1 text-sm text-red-600 hover:bg-red-50 disabled:opacity-40"
        >
          {t("common.delete")}
        </button>
      </div>

      {picking ? (
        <RolePicker
          onCancel={() => setPicking(false)}
          onPick={(roleId) => {
            let added: string | undefined;
            edit((o) => {
              const result = addNode(o, nodeId, { role: roleId });
              added = result.nodeId;
              return result.org;
            });
            setPicking(false);
            if (collapsed.has(nodeId)) setCollapsed([...collapsed].filter((id) => id !== nodeId));
            if (added) selectRole(roleId, added);
          }}
        />
      ) : null}

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </div>
  );
}

function DocEditor({ org }: { org: Org }) {
  const { t, lang } = useT();
  const apply = useDocs((s) => s.apply);
  const selectRole = useView((s) => s.selectRole);
  const [picking, setPicking] = useState(false);

  return (
    <div className="space-y-5">
      <Field label={t("editor.chartName")}>
        <input
          type="text"
          value={org.name[lang] ?? ""}
          onChange={(e) =>
            apply(org.id, (o) => ({
              ...o,
              name: withText(o.name, lang, e.target.value) ?? { [lang]: o.id },
            }))
          }
          className={inputClass}
          aria-label={t("editor.chartName")}
        />
      </Field>
      <p className="text-sm leading-relaxed text-slate-600">{t("editor.help")}</p>
      <button
        type="button"
        onClick={() => setPicking(true)}
        className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
      >
        {t("editor.addTopLevel")}
      </button>
      {picking ? (
        <RolePicker
          onCancel={() => setPicking(false)}
          onPick={(roleId) => {
            let added: string | undefined;
            apply(org.id, (o) => {
              const result = addNode(o, null, { role: roleId });
              added = result.nodeId;
              return result.org;
            });
            setPicking(false);
            if (added) selectRole(roleId, added);
          }}
        />
      ) : null}
    </div>
  );
}

/** Right-hand panel in edit mode: the selected node, or chart-level settings. */
export function EditorPanel({ org }: { org: Org }) {
  const { t } = useT();
  const { selectedNodeId, selectRole } = useView();
  const selected = selectedNodeId && findNode(org, selectedNodeId) ? selectedNodeId : undefined;

  return (
    <aside className="flex h-full w-full flex-col overflow-y-auto border-l border-slate-200 bg-slate-50 md:w-96">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
        <h2 className="text-sm font-semibold text-slate-700">
          {selected ? t("editor.editNode") : t("editor.editChart")}
        </h2>
        {selected ? (
          <button
            type="button"
            onClick={() => selectRole(undefined)}
            className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
            aria-label={t("editor.deselect")}
          >
            ✕
          </button>
        ) : null}
      </header>
      <div className="px-5 py-5">
        {selected ? (
          <NodeEditor key={selected} org={org} nodeId={selected} />
        ) : (
          <DocEditor org={org} />
        )}
      </div>
    </aside>
  );
}
