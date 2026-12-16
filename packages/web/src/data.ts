import type { Org, Process, Role } from "@gamedev-org-kit/schema";

/**
 * The repository's data/ (roles, org chart and process templates), bundled with the app. The
 * YAML is parsed at build time (the yaml-data plugin in vite.config), so this is plain data.
 * Users' own documents live in the browser and are kept apart from these (docStore and friends).
 */
const data = {
  roles: import.meta.glob<Role>("../../../data/roles/*.yaml", {
    query: "?data",
    import: "default",
    eager: true,
  }),
  orgs: import.meta.glob<Org>("../../../data/orgs/*.yaml", {
    query: "?data",
    import: "default",
    eager: true,
  }),
  processes: import.meta.glob<Process>("../../../data/processes/*.yaml", {
    query: "?data",
    import: "default",
    eager: true,
  }),
};

const inOrder = <T>(files: Record<string, T>): T[] =>
  Object.keys(files)
    .sort()
    .map((path) => files[path] as T);

export const roles: Role[] = inOrder(data.roles);
const scaleOrder = ["solo", "indie", "small", "mid", "large"];
const scaleRank = (org: Org) => (org.scale ? scaleOrder.indexOf(org.scale) : scaleOrder.length);

/** Org chart templates: general ones by size first, then genre ones, each smallest first. */
export const orgs: Org[] = inOrder(data.orgs).sort(
  (a, b) => Number(Boolean(a.genre)) - Number(Boolean(b.genre)) || scaleRank(a) - scaleRank(b),
);
/** General templates, by team size. */
export const sizeTemplates = orgs.filter((org) => !org.genre);
/** Templates shaped for a genre. */
export const genreTemplates = orgs.filter((org) => org.genre);

/** The template shown first and used for display ordering. */
export const defaultOrg: Org | undefined = orgs.find((org) => org.id === "standard") ?? orgs[0];
const styleOrder: Process["style"][] = ["sequential", "hybrid", "iterative", "flow"];
/** Process templates grouped by style: sequential first, flow last. */
export const processes: Process[] = inOrder(data.processes).sort(
  (a, b) => styleOrder.indexOf(a.style) - styleOrder.indexOf(b.style),
);

export const rolesById: ReadonlyMap<string, Role> = new Map(roles.map((role) => [role.id, role]));

/**
 * Display order for roles and teams: first appearance in the default org chart
 * (design → programming → art → support), then discipline, then id.
 */
const orgOrder = new Map<string, number>();
{
  let index = 0;
  const visit = (nodes: Org["nodes"]) => {
    for (const node of nodes) {
      if (!orgOrder.has(node.role)) orgOrder.set(node.role, index++);
      visit(node.children ?? []);
    }
  };
  visit(defaultOrg?.nodes ?? []);

  // A team that the chart shows through another node (e.g. art-team as the AD node)
  // takes the earliest position among its members.
  const inChart = [...orgOrder.entries()].sort((a, b) => a[1] - b[1]);
  for (const [roleId, order] of inChart) {
    const seen = new Set<string>([roleId]);
    let parent = rolesById.get(roleId)?.memberOf;
    while (parent !== undefined && !seen.has(parent)) {
      seen.add(parent);
      const current = orgOrder.get(parent);
      if (current === undefined || order < current) orgOrder.set(parent, order);
      parent = rolesById.get(parent)?.memberOf;
    }
  }
}

export const compareRoles = (a: Role, b: Role): number =>
  (orgOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
    (orgOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER) ||
  a.discipline.localeCompare(b.discipline) ||
  a.id.localeCompare(b.id);
