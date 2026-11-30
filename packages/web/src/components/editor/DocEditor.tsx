import { addNode } from "@gamedev-org-kit/core";
import type { Org } from "@gamedev-org-kit/schema";
import { useState } from "react";
import { useDocs } from "../../docStore";
import { useT } from "../../i18n";
import { useRoles } from "../../roles";
import { useView } from "../../store";
import { Field, inputClass, withText } from "../fields";
import { RolePicker } from "../RolePicker";
import { CustomRolesSection } from "./CustomRoles";
import { addCustomRoleNode } from "./helpers";

export function DocEditor({ org }: { org: Org }) {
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
