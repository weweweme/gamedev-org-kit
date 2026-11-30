import type { OrgView, OrgViewNode } from "@gamedev-org-kit/core";
import type { Role } from "@gamedev-org-kit/schema";

const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, "");

/** True when the node's label, role names (any language), or aliases contain the query. */
export function nodeMatches(
  node: OrgViewNode,
  query: string,
  rolesById: ReadonlyMap<string, Role>,
): boolean {
  const q = normalize(query);
  if (!q) return false;
  const role = rolesById.get(node.roleId);
  const haystack = [
    ...Object.values(node.label),
    ...Object.values(role?.name ?? {}),
    ...(role?.aliases ?? []),
    ...node.people.map((person) => person.name),
    ...node.alsoCovers.flatMap((id) => Object.values(rolesById.get(id)?.name ?? {})),
    node.roleId,
  ];
  return haystack.some((text) => normalize(text).includes(q));
}

/** All ancestors of the given nodes in a view, following its edges upward. */
export function ancestorsOf(view: OrgView, nodeIds: Iterable<string>): Set<string> {
  const parentOf = new Map(view.edges.map((edge) => [edge.target, edge.source]));
  const result = new Set<string>();
  for (const id of nodeIds) {
    let current = parentOf.get(id);
    while (current !== undefined && !result.has(current)) {
      result.add(current);
      current = parentOf.get(current);
    }
  }
  return result;
}
