import {
  addCustomRole,
  pickText,
  removeCustomRole,
  uniqueCustomRoleId,
  updateCustomRole,
  usedCustomRoleIds,
} from "@gamedev-org-kit/core";
import type { Discipline, Org } from "@gamedev-org-kit/schema";
import { useState } from "react";
import { rolesById as libraryRoles } from "../../data";
import { disciplineColor, disciplineLabel, disciplines } from "../../disciplines";
import { useDocs } from "../../docStore";
import { useT } from "../../i18n";
import { useRoles } from "../../roles";
import { Field, inputClass, withText } from "../fields";

/** Name, discipline, team, and summary of one custom role. */
export function CustomRoleFields({ org, roleId }: { org: Org; roleId: string }) {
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
export function CustomRolesSection({ org }: { org: Org }) {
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
