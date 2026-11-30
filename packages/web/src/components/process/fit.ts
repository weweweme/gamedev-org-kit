import { type Coverage, type NodeRef, pickText, type RoleFit } from "@gamedev-org-kit/core";
import type { Role } from "@gamedev-org-kit/schema";
import type { TFunction } from "i18next";
import { rolesById } from "../../data";
import type { Lang } from "../../i18n";

export const coverageStyle: Record<Coverage, { chip: string; dot: string; text: string }> = {
  covered: {
    chip: "border-emerald-300 bg-emerald-50",
    dot: "bg-emerald-500",
    text: "text-emerald-700",
  },
  shared: { chip: "border-amber-300 bg-amber-50", dot: "bg-amber-500", text: "text-amber-700" },
  missing: { chip: "border-rose-300 bg-rose-50", dot: "bg-rose-500", text: "text-rose-700" },
};

export type Roles = ReadonlyMap<string, Role>;

export const roleName = (id: string, lang: Lang, roles: Roles = rolesById) =>
  pickText(roles.get(id)?.name, lang) || id;

/**
 * Node names as shown in the chart (label override first), capped for tooltips.
 * With markHats, a node that holds the role only through alsoCovers gets a "(also)" mark.
 */
export function nodeNames(
  refs: NodeRef[],
  lang: Lang,
  t: TFunction,
  roles: Roles,
  limit = 4,
  markHats = false,
): string {
  const names = [
    ...new Set(
      refs.map((r) => {
        const name = pickText(r.label, lang) || roleName(r.roleId, lang, roles);
        return markHats && r.extraHat ? `${name} (${t("hats.short")})` : name;
      }),
    ),
  ];
  const shown = names.slice(0, limit).join(", ");
  return names.length > limit
    ? `${shown} ${t("process.fit.more", { count: names.length - limit })}`
    : shown;
}

export function fitDescription(fit: RoleFit, lang: Lang, t: TFunction, roles: Roles): string {
  if (fit.status === "covered") {
    const held = t("process.fit.heldBy", {
      names: nodeNames(fit.holders, lang, t, roles, 4, true),
    });
    return fit.optionalOnly ? `${held} (${t("process.fit.optionalOnly")})` : held;
  }
  if (fit.status === "shared") {
    return t("process.fit.sharedBy", { names: nodeNames(fit.teammates, lang, t, roles) });
  }
  return t("process.fit.nobody");
}
