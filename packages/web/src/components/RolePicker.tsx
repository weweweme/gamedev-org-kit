import { pickText, roleMatches } from "@gamedev-org-kit/core";
import type { Role } from "@gamedev-org-kit/schema";
import { useMemo, useState } from "react";
import { compareRoles, roles, rolesById } from "../data";
import { disciplineColor, disciplineLabel } from "../disciplines";
import { useT } from "../i18n";
import { useRoles } from "../roles";

const sortedRoles = [...roles].sort(compareRoles);

const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, "");

/** Name or alias match ranks above a match found only in the description. */
const rank = (role: Role, query: string) => {
  const q = normalize(query);
  const names = [...Object.values(role.name), ...(role.aliases ?? []), role.id].map(normalize);
  if (names.some((name) => name.startsWith(q))) return 0;
  if (names.some((name) => name.includes(q))) return 1;
  return 2;
};

/**
 * Searchable list of roles: the chart's custom roles first, then the library (teams included).
 * Calls onPick with the role id. With onCreate, a typed name that matches no role can become a
 * new custom role.
 */
export function RolePicker({
  onPick,
  onCancel,
  onCreate,
  libraryOnly = false,
  exclude,
}: {
  onPick: (roleId: string) => void;
  onCancel: () => void;
  onCreate?: (name: string) => void;
  /** Hide the current chart's custom roles (e.g. when editing a process). */
  libraryOnly?: boolean;
  /** Role ids to leave out (e.g. roles a node already holds). */
  exclude?: ReadonlySet<string>;
}) {
  const { t, lang } = useT();
  const [query, setQuery] = useState("");
  const allRoles = useRoles();
  const candidates = useMemo(
    () =>
      libraryOnly
        ? sortedRoles
        : [...[...allRoles.values()].filter((r) => !rolesById.has(r.id)), ...sortedRoles],
    [allRoles, libraryOnly],
  );
  const matches = useMemo(
    () =>
      candidates
        .filter((role) => !exclude?.has(role.id) && roleMatches(role, query))
        .map((role, order) => ({ role, order, rank: rank(role, query) }))
        .sort((a, b) => a.rank - b.rank || a.order - b.order)
        .map(({ role }) => role),
    [query, candidates, exclude],
  );
  const name = query.trim();
  const exact = matches.some((role) =>
    Object.values(role.name).some((n) => normalize(n) === normalize(name)),
  );
  const canCreate = Boolean(onCreate && name && !exact);

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex items-center gap-2">
        <input
          // biome-ignore lint/a11y/noAutofocus: the picker opens on an explicit click
          autoFocus
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onCancel();
            if (e.key !== "Enter") return;
            if (matches[0]) onPick(matches[0].id);
            else if (canCreate) onCreate?.(name);
          }}
          placeholder={t("picker.placeholder")}
          aria-label={t("picker.label")}
          className="min-w-0 flex-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-sm focus:border-slate-400 focus:outline-none"
        />
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
        >
          {t("common.cancel")}
        </button>
      </div>
      <ul className="max-h-64 overflow-y-auto">
        {matches.map((role) => (
          <li key={role.id}>
            <button
              type="button"
              onClick={() => onPick(role.id)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100"
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: disciplineColor(role.discipline) }}
              />
              <span className={`flex-1 truncate ${role.isGroup ? "font-semibold" : ""}`}>
                {pickText(role.name, lang)}
              </span>
              <span className="shrink-0 text-xs text-slate-400">
                {!rolesById.has(role.id) ? `${t("customRoles.short")} · ` : ""}
                {role.isGroup ? t("common.team") : disciplineLabel(role.discipline)}
              </span>
            </button>
          </li>
        ))}
        {matches.length === 0 && !canCreate ? (
          <li className="px-2 py-3 text-sm text-slate-500">{t("picker.empty")}</li>
        ) : null}
        {canCreate ? (
          <li className="mt-1 border-t border-slate-100 pt-1">
            <button
              type="button"
              onClick={() => onCreate?.(name)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-indigo-700 hover:bg-indigo-50"
            >
              <span aria-hidden>＋</span>
              <span className="flex-1 truncate">{t("customRoles.createFromPicker", { name })}</span>
            </button>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
