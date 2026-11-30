import {
  addCustomRole,
  addNode,
  findNode,
  pickText,
  uniqueCustomRoleId,
} from "@gamedev-org-kit/core";
import type { Org, Role } from "@gamedev-org-kit/schema";
import { rolesById as libraryRoles } from "../../data";
import type { Lang } from "../../i18n";

export const nodeName = (
  org: Org,
  nodeId: string,
  lang: Lang,
  roles: ReadonlyMap<string, Role>,
) => {
  const node = findNode(org, nodeId)?.node;
  if (!node) return nodeId;
  return pickText(node.label, lang) || pickText(roles.get(node.role)?.name, lang) || node.role;
};

/**
 * Adds a custom role named `name` and a node using it, in one edit (one undo step).
 * The new role takes its discipline and team from the parent node: a team parent becomes its
 * team, otherwise it shares the parent's team.
 */
export function addCustomRoleNode(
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
