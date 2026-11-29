import { rolesForOrg } from "@gamedev-org-kit/core";
import type { Org, Role } from "@gamedev-org-kit/schema";
import { useMemo } from "react";
import { useCurrentOrg } from "./currentOrg";
import { rolesById } from "./data";

/** Library roles plus the current chart's custom roles. */
export function useRoles(): ReadonlyMap<string, Role> {
  const { org } = useCurrentOrg();
  const customRoles = org?.customRoles;
  return useMemo(
    () => rolesForOrg(customRoles ? ({ customRoles } as Org) : undefined, rolesById),
    [customRoles],
  );
}

/** True when the role id is one of the chart's custom roles (not in the library). */
export const isCustomRole = (org: Org | undefined, roleId: string) =>
  !rolesById.has(roleId) && (org?.customRoles?.some((r) => r.id === roleId) ?? false);
