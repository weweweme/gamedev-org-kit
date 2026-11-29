import type { Role } from "@gamedev-org-kit/schema";

/**
 * Helpers over the role.memberOf hierarchy (team → sub-team → role).
 * memberOf is the industry-typical placement; org charts decide actual placement.
 */

export interface TeamTreeNode {
  team: Role;
  children: TeamTreeNode[];
  /** Non-team roles directly in this team. */
  memberCount: number;
  /** Non-team roles in this team and all sub-teams. */
  totalMemberCount: number;
}

/** Teams from the top down to the role's direct team, e.g. [art-team, background-team]. */
export function teamPath(role: Role, rolesById: ReadonlyMap<string, Role>): Role[] {
  const path: Role[] = [];
  const seen = new Set<string>([role.id]);
  let current = role.memberOf ? rolesById.get(role.memberOf) : undefined;
  while (current && !seen.has(current.id)) {
    path.unshift(current);
    seen.add(current.id);
    current = current.memberOf ? rolesById.get(current.memberOf) : undefined;
  }
  return path;
}

/** True when the role belongs to the team directly or through any sub-team. */
export function isInTeam(
  role: Role,
  teamId: string,
  rolesById: ReadonlyMap<string, Role>,
): boolean {
  return teamPath(role, rolesById).some((team) => team.id === teamId);
}

/** Team hierarchy built from isGroup roles, in input order. */
export function buildTeamTree(roles: readonly Role[]): TeamTreeNode[] {
  const teams = roles.filter((role) => role.isGroup);
  const teamIds = new Set(teams.map((team) => team.id));
  const nodes = new Map<string, TeamTreeNode>(
    teams.map((team) => [team.id, { team, children: [], memberCount: 0, totalMemberCount: 0 }]),
  );

  const roots: TeamTreeNode[] = [];
  for (const team of teams) {
    const node = nodes.get(team.id) as TeamTreeNode;
    const parent =
      team.memberOf && teamIds.has(team.memberOf) ? nodes.get(team.memberOf) : undefined;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }

  for (const role of roles) {
    if (role.isGroup || !role.memberOf) continue;
    const node = nodes.get(role.memberOf);
    if (node) node.memberCount++;
  }

  const total = (node: TeamTreeNode, seen = new Set<string>()): number => {
    if (seen.has(node.team.id)) return 0;
    seen.add(node.team.id);
    node.totalMemberCount =
      node.memberCount + node.children.reduce((sum, c) => sum + total(c, seen), 0);
    return node.totalMemberCount;
  };
  for (const root of roots) total(root);

  return roots;
}

const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, "");

/** True when the role's names (any language), aliases, id, or summary contain the query. */
export function roleMatches(role: Role, query: string): boolean {
  const q = normalize(query);
  if (!q) return true;
  const haystack = [
    ...Object.values(role.name),
    ...(role.aliases ?? []),
    role.id,
    ...Object.values(role.summary),
  ];
  return haystack.some((text) => normalize(text).includes(q));
}
