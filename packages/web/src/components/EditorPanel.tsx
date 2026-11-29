import {
  addCustomRole,
  addNode,
  allNodeIds,
  findNode,
  moveNode,
  pickText,
  removeCustomRole,
  removeNode,
  reorderNode,
  subtreeIds,
  uniqueCustomRoleId,
  updateCustomRole,
  updateNode,
  usedCustomRoleIds,
} from "@gamedev-org-kit/core";
import type { Discipline, LocalizedText, Org, Person, Role } from "@gamedev-org-kit/schema";
import { type ReactNode, useState } from "react";
import { rolesById as libraryRoles } from "../data";
import { disciplineColor, disciplineLabel, disciplines } from "../disciplines";
import { useDocs } from "../docStore";
import { type Lang, useT } from "../i18n";
import { isCustomRole, useRoles } from "../roles";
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

const nodeName = (org: Org, nodeId: string, lang: Lang, roles: ReadonlyMap<string, Role>) => {
  const node = findNode(org, nodeId)?.node;
  if (!node) return nodeId;
  return pickText(node.label, lang) || pickText(roles.get(node.role)?.name, lang) || node.role;
};

/**
 * Adds a custom role named `name` and a node using it, in one edit (one undo step).
 * The new role takes its discipline and team from the parent node: a team parent becomes its
 * team, otherwise it shares the parent's team.
 */
function addCustomRoleNode(
  org: Org,
  parentId: string | null,
  name: string,
  lang: Lang,
  roles: ReadonlyMap<string, Role>,
): { org: Org; nodeId: string; roleId: string } {
  const parentRole = parentId ? roles.get(findNode(org, parentId)?.node.role ?? "") : undefined;
  const roleId = uniqueCustomRoleId(org, libraryRoles);
  const memberOf = parentRole?.isGroup ? parentRole.id : parentRole?.memberOf;
  const withRole = addCustomRole(org, {
    id: roleId,
    name: { [lang]: name },
    discipline: parentRole?.discipline ?? "design",
    ...(memberOf ? { memberOf } : {}),
  });
  const result = addNode(withRole, parentId, { role: roleId });
  return { org: result.org, nodeId: result.nodeId, roleId };
}

/** People in one position: edit names and titles, add by typing a name and pressing Enter. */
function PeopleField({
  people,
  headcount,
  onChange,
}: {
  people: Person[];
  headcount: number | undefined;
  onChange: (people: Person[]) => void;
}) {
  const { t } = useT();
  const [draft, setDraft] = useState("");
  const add = () => {
    const name = draft.trim();
    if (!name) return;
    onChange([...people, { name }]);
    setDraft("");
  };
  const set = (index: number, patch: Partial<Person>) =>
    onChange(people.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  const open = headcount !== undefined ? headcount - people.length : 0;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-semibold text-slate-500">{t("people.title")}</span>
        {headcount !== undefined && people.length > 0 ? (
          <span className={`text-xs ${open > 0 ? "text-amber-700" : "text-slate-500"}`}>
            {t("people.assigned", { assigned: people.length, count: headcount })}
            {open > 0 ? ` · ${t("people.open", { count: open })}` : ""}
          </span>
        ) : null}
      </div>
      {people.map((person, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows have no stable id; order is the identity
        <div key={index} className="flex items-center gap-1.5">
          <input
            type="text"
            value={person.name}
            onChange={(e) => set(index, { name: e.target.value })}
            onBlur={() => {
              // Tidy on leaving the field: trim, and drop a row whose name was cleared.
              const name = person.name.trim();
              if (!name) onChange(people.filter((_, i) => i !== index));
              else if (name !== person.name) set(index, { name });
            }}
            className={`${inputClass} flex-[3]`}
            aria-label={t("people.name")}
          />
          <input
            type="text"
            value={person.title ?? ""}
            placeholder={t("people.titlePlaceholder")}
            onChange={(e) => set(index, { title: e.target.value })}
            onBlur={() => {
              const title = person.title?.trim();
              if (title !== person.title) set(index, { title: title ?? "" });
            }}
            className={`${inputClass} flex-[2]`}
            aria-label={t("people.titleLabel")}
          />
          <button
            type="button"
            onClick={() => onChange(people.filter((_, i) => i !== index))}
            className="rounded px-1.5 py-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
            aria-label={t("people.remove", { name: person.name })}
          >
            ✕
          </button>
        </div>
      ))}
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={draft}
          placeholder={t("people.addPlaceholder")}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add();
            }
          }}
          className={inputClass}
          aria-label={t("people.addLabel")}
        />
        <button
          type="button"
          onClick={add}
          disabled={!draft.trim()}
          className="shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40"
        >
          {t("people.add")}
        </button>
      </div>
      <p className="text-xs leading-relaxed text-slate-400">{t("people.privacy")}</p>
    </div>
  );
}

/** Name, discipline, team, and summary of one custom role. */
function CustomRoleFields({ org, roleId }: { org: Org; roleId: string }) {
  const { t, lang } = useT();
  const apply = useDocs((s) => s.apply);
  const roles = useRoles();
  const custom = org.customRoles?.find((r) => r.id === roleId);
  if (!custom) return null;
  const update = (patch: Parameters<typeof updateCustomRole>[2]) =>
    apply(org.id, (o) => updateCustomRole(o, roleId, patch));
  const teams = [...roles.values()].filter((r) => r.isGroup && r.id !== roleId);

  return (
    <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
      <Field label={t("customRoles.name")}>
        <input
          type="text"
          value={custom.name[lang] ?? ""}
          placeholder={pickText(custom.name, lang)}
          onChange={(e) =>
            update({ name: withText(custom.name, lang, e.target.value) ?? custom.name })
          }
          className={inputClass}
          aria-label={t("customRoles.name")}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("customRoles.discipline")}>
          <select
            value={custom.discipline}
            onChange={(e) => update({ discipline: e.target.value as Discipline })}
            className={inputClass}
            aria-label={t("customRoles.discipline")}
          >
            {(Object.keys(disciplines) as Discipline[]).map((d) => (
              <option key={d} value={d}>
                {disciplineLabel(d)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("customRoles.team")}>
          <select
            value={custom.memberOf ?? ""}
            onChange={(e) => update({ memberOf: e.target.value || null })}
            className={inputClass}
            aria-label={t("customRoles.team")}
          >
            <option value="">{t("customRoles.noTeam")}</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {pickText(team.name, lang)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={custom.isGroup ?? false}
          onChange={(e) => update({ isGroup: e.target.checked || null })}
        />
        {t("customRoles.isGroup")}
      </label>
      <Field label={t("customRoles.summary")}>
        <textarea
          value={custom.summary?.[lang] ?? ""}
          rows={2}
          onChange={(e) => update({ summary: withText(custom.summary, lang, e.target.value) })}
          className={inputClass}
          aria-label={t("customRoles.summary")}
        />
      </Field>
    </div>
  );
}

/** Chart-level list of custom roles: add, edit, and delete unused ones. */
function CustomRolesSection({ org }: { org: Org }) {
  const { t, lang } = useT();
  const apply = useDocs((s) => s.apply);
  const [open, setOpen] = useState<string>();
  const used = usedCustomRoleIds(org);
  const customRoles = org.customRoles ?? [];

  const create = () => {
    const id = uniqueCustomRoleId(org, libraryRoles);
    apply(org.id, (o) =>
      addCustomRole(o, {
        id,
        name: { [lang]: t("customRoles.defaultName") },
        discipline: "design",
      }),
    );
    setOpen(id);
  };

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-slate-500">
          {t("customRoles.title")} {customRoles.length ? customRoles.length : ""}
        </h3>
        <button
          type="button"
          onClick={create}
          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100"
        >
          {t("customRoles.add")}
        </button>
      </div>
      {customRoles.length === 0 ? (
        <p className="text-xs leading-relaxed text-slate-500">{t("customRoles.empty")}</p>
      ) : (
        <ul className="space-y-2">
          {customRoles.map((role) => (
            <li key={role.id} className="space-y-2 rounded-lg border border-slate-200 bg-white p-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(open === role.id ? undefined : role.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm"
                  aria-expanded={open === role.id}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: disciplineColor(role.discipline) }}
                  />
                  <span className={`truncate ${role.isGroup ? "font-semibold" : ""}`}>
                    {pickText(role.name, lang)}
                  </span>
                  <span className="shrink-0 text-xs text-slate-400">
                    {used.has(role.id) ? t("customRoles.inUse") : t("customRoles.unused")}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={used.has(role.id)}
                  title={used.has(role.id) ? t("customRoles.cannotDelete") : undefined}
                  onClick={() => apply(org.id, (o) => removeCustomRole(o, role.id))}
                  className="rounded px-1.5 py-0.5 text-xs text-red-600 hover:bg-red-50 disabled:opacity-30"
                >
                  {t("common.delete")}
                </button>
              </div>
              {open === role.id ? <CustomRoleFields org={org} roleId={role.id} /> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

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

function DocEditor({ org }: { org: Org }) {
  const { t, lang } = useT();
  const apply = useDocs((s) => s.apply);
  const selectRole = useView((s) => s.selectRole);
  const [picking, setPicking] = useState(false);
  const rolesById = useRoles();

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
          onCreate={(name) => {
            let added: { nodeId: string; roleId: string } | undefined;
            apply(org.id, (o) => {
              const result = addCustomRoleNode(o, null, name, lang, rolesById);
              added = result;
              return result.org;
            });
            setPicking(false);
            if (added) selectRole(added.roleId, added.nodeId);
          }}
        />
      ) : null}
      <CustomRolesSection org={org} />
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
