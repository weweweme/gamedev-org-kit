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
import type { Org } from "@gamedev-org-kit/schema";
import { useState } from "react";
import { rolesById as libraryRoles } from "../../data";
import { disciplineColor, disciplineLabel } from "../../disciplines";
import { useDocs } from "../../docStore";
import { useT } from "../../i18n";
import { isCustomRole, useRoles } from "../../roles";
import { useView } from "../../store";
import { Field, inputClass, withText } from "../fields";
import { RolePicker } from "../RolePicker";
import { CustomRoleFields } from "./CustomRoles";
import { addCustomRoleNode, nodeName } from "./helpers";
import { PeopleField } from "./PeopleField";

export function NodeEditor({ org, nodeId }: { org: Org; nodeId: string }) {
  const { t, lang } = useT();
  const apply = useDocs((s) => s.apply);
  const { selectRole, collapsed, setCollapsed } = useView();
  const [picking, setPicking] = useState(false);
  const [pickingHat, setPickingHat] = useState(false);
  const [error, setError] = useState<string>();
  const rolesById = useRoles();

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
        <h3 className="text-lg font-semibold text-slate-900">
          {nodeName(org, nodeId, lang, rolesById)}
        </h3>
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
              {libraryRoles.has(r.id) ? "" : ` · ${t("customRoles.short")}`}
            </option>
          ))}
        </select>
      </Field>

      {isCustomRole(org, node.role) ? <CustomRoleFields org={org} roleId={node.role} /> : null}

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

      <PeopleField
        people={node.people ?? []}
        headcount={node.headcount}
        onChange={(people) => edit((o) => updateNode(o, nodeId, { people }))}
      />

      <Field label={t("hats.label")}>
        <div className="space-y-2">
          {node.alsoCovers?.length ? (
            <ul className="flex flex-wrap gap-1.5" aria-label={t("hats.label")}>
              {node.alsoCovers.map((id) => {
                const hat = rolesById.get(id);
                return (
                  <li
                    key={id}
                    className="flex items-center gap-1 rounded-full border border-slate-200 bg-white py-0.5 pr-1 pl-2 text-xs text-slate-700"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: disciplineColor(hat?.discipline) }}
                    />
                    {pickText(hat?.name, lang) || id}
                    <button
                      type="button"
                      onClick={() =>
                        edit((o) =>
                          updateNode(o, nodeId, {
                            alsoCovers: (node.alsoCovers ?? []).filter((other) => other !== id),
                          }),
                        )
                      }
                      className="rounded-full px-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      aria-label={t("hats.remove", { name: pickText(hat?.name, lang) || id })}
                    >
                      ✕
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">{t("hats.hint")}</p>
          )}
          {pickingHat ? (
            <RolePicker
              exclude={new Set([node.role, ...(node.alsoCovers ?? [])])}
              onCancel={() => setPickingHat(false)}
              onPick={(roleId) => {
                edit((o) =>
                  updateNode(o, nodeId, { alsoCovers: [...(node.alsoCovers ?? []), roleId] }),
                );
                setPickingHat(false);
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => setPickingHat(true)}
              className="rounded-md border border-dashed border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100"
            >
              {t("hats.add")}
            </button>
          )}
        </div>
      </Field>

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
              {nodeName(org, id, lang, rolesById)}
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
                    name: nodeName(org, nodeId, lang, rolesById),
                    count: count - 1,
                  })
                : t("editor.confirmDelete", { name: nodeName(org, nodeId, lang, rolesById) });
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
          onCreate={(name) => {
            let added: { nodeId: string; roleId: string } | undefined;
            edit((o) => {
              const result = addCustomRoleNode(o, nodeId, name, lang, rolesById);
              added = result;
              return result.org;
            });
            setPicking(false);
            if (collapsed.has(nodeId)) setCollapsed([...collapsed].filter((id) => id !== nodeId));
            if (added) selectRole(added.roleId, added.nodeId);
          }}
        />
      ) : null}

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </div>
  );
}
