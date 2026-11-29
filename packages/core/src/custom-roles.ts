import type { CustomRole, Org, Role } from "@gamedev-org-kit/schema";

/** A custom role as a library-shaped Role, so views and checks can treat both the same. */
export function customRoleToRole(custom: CustomRole): Role {
  return {
    schemaVersion: 1,
    id: custom.id,
    name: custom.name,
    discipline: custom.discipline,
    summary: custom.summary ?? {},
    ...(custom.isGroup ? { isGroup: true } : {}),
    ...(custom.memberOf ? { memberOf: custom.memberOf } : {}),
  };
}

/**
 * Library roles plus the chart's own custom roles. A custom role never replaces a library
 * role with the same id (that clash is reported by checkReferences).
 */
export function rolesForOrg(
  org: Org | undefined,
  libraryRoles: ReadonlyMap<string, Role>,
): ReadonlyMap<string, Role> {
  if (!org?.customRoles?.length) return libraryRoles;
  const merged = new Map(libraryRoles);
  for (const custom of org.customRoles) {
    if (!merged.has(custom.id)) merged.set(custom.id, customRoleToRole(custom));
  }
  return merged;
}

/** Ids of custom roles used by at least one node. */
export function usedCustomRoleIds(org: Org): Set<string> {
  const custom = new Set((org.customRoles ?? []).map((r) => r.id));
  const used = new Set<string>();
  const walk = (nodes: Org["nodes"]) => {
    for (const node of nodes) {
      if (custom.has(node.role)) used.add(node.role);
      walk(node.children ?? []);
    }
  };
  walk(org.nodes);
  return used;
}

/** "custom-1", "custom-2", ... not used by library roles or the chart's custom roles. */
export function uniqueCustomRoleId(org: Org, libraryRoles: ReadonlyMap<string, Role>): string {
  const taken = new Set([...libraryRoles.keys(), ...(org.customRoles ?? []).map((r) => r.id)]);
  let n = 1;
  while (taken.has(`custom-${n}`)) n++;
  return `custom-${n}`;
}

export function addCustomRole(org: Org, role: CustomRole): Org {
  if (org.customRoles?.some((r) => r.id === role.id)) {
    throw new Error(`Custom role "${role.id}" already exists`);
  }
  return { ...org, customRoles: [...(org.customRoles ?? []), role] };
}

export type CustomRolePatch = {
  [K in keyof Omit<CustomRole, "id">]?: CustomRole[K] | null;
};

/** Updates a custom role; null removes an optional field. */
export function updateCustomRole(org: Org, id: string, patch: CustomRolePatch): Org {
  const index = org.customRoles?.findIndex((r) => r.id === id) ?? -1;
  const current = org.customRoles?.[index];
  if (!current || !org.customRoles) throw new Error(`Custom role "${id}" not found`);
  const next: Record<string, unknown> = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === undefined) delete next[key];
    else next[key] = value;
  }
  const customRoles = [...org.customRoles];
  customRoles[index] = next as unknown as CustomRole;
  return { ...org, customRoles };
}

/** Removes an unused custom role. Throws when a node or another custom role still uses it. */
export function removeCustomRole(org: Org, id: string): Org {
  if (usedCustomRoleIds(org).has(id)) throw new Error(`Custom role "${id}" is used by a node`);
  if (org.customRoles?.some((r) => r.memberOf === id)) {
    throw new Error(`Custom role "${id}" is a team for other custom roles`);
  }
  const customRoles = (org.customRoles ?? []).filter((r) => r.id !== id);
  const { customRoles: _drop, ...rest } = org;
  return customRoles.length ? { ...rest, customRoles } : rest;
}
