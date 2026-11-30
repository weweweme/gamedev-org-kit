import type {
  Discipline,
  LocalizedText,
  Org,
  OrgNode,
  Person,
  Role,
} from "@gamedev-org-kit/schema";

/**
 * Turns an org chart tree into a flat list of visible nodes and parent→child edges
 * for a given detail level and variant. Pure function: no layout, no UI.
 */

export type DetailLevel = "simple" | "detailed";

export interface OrgViewOptions {
  detail: DetailLevel;
  /** Variant id from org.variants; undefined = the base structure. */
  variantId?: string | undefined;
  /** Node ids whose descendants are hidden. */
  collapsed?: ReadonlySet<string> | undefined;
}

export interface OrgViewNode {
  id: string;
  roleId: string;
  /** Node label override, else the role name. */
  label: LocalizedText;
  discipline: Discipline | undefined;
  isGroup: boolean;
  optional: boolean;
  notes: LocalizedText | undefined;
  /** Distance from a root in the visible tree (roots = 0). */
  depth: number;
  /** Number of children at this detail level (counted even when collapsed). */
  childCount: number;
  /** Number of descendants at this detail level (counted even when collapsed). */
  descendantCount: number;
  /** True when this node is collapsed and has children. */
  collapsed: boolean;
  /** People in this position, when the chart says. */
  headcount: number | undefined;
  /** Sum of headcount over this node and all its descendants (hidden ones included); 0 when none is set. */
  totalHeadcount: number;
  /** People assigned to this position. */
  people: Person[];
  /** Other roles this position also covers (several hats). */
  alsoCovers: string[];
  /** People assigned over this node and all its descendants (hidden ones included). */
  totalPeople: number;
}

export interface OrgViewEdge {
  id: string;
  source: string;
  target: string;
}

/**
 * Work passing between two shown nodes, from roles' `collaborates` entries.
 * Directed from the node that hands work over (gives) to the one that takes it (receives).
 */
export interface OrgViewFlow {
  id: string;
  source: string;
  target: string;
  /** What passes along this flow; empty when the roles only say they work together. */
  items: LocalizedText[];
  /** True when an end is a hidden node folded into its nearest shown ancestor. */
  rolledUp: boolean;
}

export interface OrgView {
  nodes: OrgViewNode[];
  edges: OrgViewEdge[];
  flows: OrgViewFlow[];
}

interface FlatNode {
  node: OrgNode;
  parentId: string | null;
  order: number;
}

export function buildOrgView(
  org: Org,
  rolesById: ReadonlyMap<string, Role>,
  { detail, variantId, collapsed = new Set() }: OrgViewOptions,
): OrgView {
  const flat = new Map<string, FlatNode>();
  let order = 0;
  const walk = (node: OrgNode, parentId: string | null) => {
    flat.set(node.id, { node, parentId, order: order++ });
    for (const child of node.children ?? []) walk(child, node.id);
  };
  for (const root of org.nodes) walk(root, null);

  const variant = variantId ? org.variants?.find((v) => v.id === variantId) : undefined;
  if (variantId && !variant) throw new Error(`Unknown variant "${variantId}" in org "${org.id}"`);

  const parentOf = new Map<string, string | null>();
  for (const [id, { parentId }] of flat) parentOf.set(id, parentId);
  for (const [id, newParent] of Object.entries(variant?.parentOverrides ?? {})) {
    if (flat.has(id) && (newParent === null || flat.has(newParent))) parentOf.set(id, newParent);
  }

  const isVisible = (id: string) => detail === "detailed" || flat.get(id)?.node.level === "simple";

  // Nearest visible ancestor, so a simple node under a hidden detailed node still connects.
  const visibleParent = (id: string): string | null => {
    const seen = new Set<string>([id]);
    let current = parentOf.get(id) ?? null;
    while (current !== null && !isVisible(current)) {
      if (seen.has(current)) return null;
      seen.add(current);
      current = parentOf.get(current) ?? null;
    }
    return current;
  };

  const visibleIds = [...flat.values()]
    .filter(({ node }) => isVisible(node.id))
    .sort((a, b) => a.order - b.order)
    .map(({ node }) => node.id);

  const parentById = new Map(visibleIds.map((id) => [id, visibleParent(id)] as const));

  const childCount = new Map<string, number>();
  for (const parent of parentById.values()) {
    if (parent !== null) childCount.set(parent, (childCount.get(parent) ?? 0) + 1);
  }

  const childrenOf = new Map<string, string[]>();
  for (const [id, parent] of parentById) {
    if (parent === null) continue;
    const list = childrenOf.get(parent) ?? [];
    list.push(id);
    childrenOf.set(parent, list);
  }

  const descendantCount = (id: string, seen = new Set<string>()): number => {
    if (seen.has(id)) return 0;
    seen.add(id);
    let total = 0;
    for (const child of childrenOf.get(id) ?? []) total += 1 + descendantCount(child, seen);
    return total;
  };

  // Headcount sums the whole subtree, hidden detailed nodes included, so a team shows
  // its real size at the simple level too.
  const allChildrenOf = new Map<string, string[]>();
  for (const [id, parent] of parentOf) {
    if (parent === null) continue;
    allChildrenOf.set(parent, [...(allChildrenOf.get(parent) ?? []), id]);
  }
  const subtreeSum = (
    id: string,
    value: (node: OrgNode) => number,
    seen = new Set<string>(),
  ): number => {
    if (seen.has(id)) return 0;
    seen.add(id);
    const node = flat.get(id)?.node;
    let total = node ? value(node) : 0;
    for (const child of allChildrenOf.get(id) ?? []) total += subtreeSum(child, value, seen);
    return total;
  };
  const totalHeadcount = (id: string) => subtreeSum(id, (node) => node.headcount ?? 0);
  const totalPeople = (id: string) => subtreeSum(id, (node) => node.people?.length ?? 0);

  // A node is hidden when any ancestor in the visible tree is collapsed.
  const hasCollapsedAncestor = (id: string): boolean => {
    const seen = new Set<string>([id]);
    let current = parentById.get(id) ?? null;
    while (current !== null && !seen.has(current)) {
      if (collapsed.has(current)) return true;
      seen.add(current);
      current = parentById.get(current) ?? null;
    }
    return false;
  };

  const shownIds = visibleIds.filter((id) => !hasCollapsedAncestor(id));
  const shown = new Set(shownIds);

  const depthOf = (id: string): number => {
    let depth = 0;
    const seen = new Set<string>([id]);
    let current = parentById.get(id) ?? null;
    while (current !== null && !seen.has(current)) {
      seen.add(current);
      depth++;
      current = parentById.get(current) ?? null;
    }
    return depth;
  };

  const nodes: OrgViewNode[] = shownIds.map((id) => {
    const { node } = flat.get(id) as FlatNode;
    const role = rolesById.get(node.role);
    return {
      id,
      roleId: node.role,
      label: node.label ?? role?.name ?? { en: node.role },
      discipline: role?.discipline,
      isGroup: role?.isGroup ?? false,
      optional: node.optional ?? false,
      notes: node.notes,
      depth: depthOf(id),
      childCount: childCount.get(id) ?? 0,
      descendantCount: descendantCount(id),
      collapsed: collapsed.has(id) && (childCount.get(id) ?? 0) > 0,
      headcount: node.headcount,
      totalHeadcount: totalHeadcount(id),
      people: node.people ?? [],
      alsoCovers: node.alsoCovers ?? [],
      totalPeople: totalPeople(id),
    };
  });

  const edges: OrgViewEdge[] = [];
  for (const [id, parent] of parentById) {
    if (parent !== null && shown.has(id)) {
      edges.push({ id: `${parent}->${id}`, source: parent, target: id });
    }
  }

  return { nodes, edges, flows: buildFlows(flat, parentOf, shown, rolesById) };
}

function buildFlows(
  flat: ReadonlyMap<string, FlatNode>,
  parentOf: ReadonlyMap<string, string | null>,
  shown: ReadonlySet<string>,
  rolesById: ReadonlyMap<string, Role>,
): OrgViewFlow[] {
  // Nearest shown node at or above id (hidden by detail level or collapse).
  const shownOf = (id: string): string | null => {
    const seen = new Set<string>();
    let current: string | null = id;
    while (current !== null && !shown.has(current)) {
      if (seen.has(current)) return null;
      seen.add(current);
      current = parentOf.get(current) ?? null;
    }
    return current;
  };

  const nodesByRole = new Map<string, string[]>();
  for (const [id, { node }] of flat)
    nodesByRole.set(node.role, [...(nodesByRole.get(node.role) ?? []), id]);

  const flows = new Map<string, OrgViewFlow>();
  const add = (from: string, to: string, item: LocalizedText | undefined) => {
    const source = shownOf(from);
    const target = shownOf(to);
    if (source === null || target === null || source === target) return;
    const id = `${source}~>${target}`;
    const flow = flows.get(id) ?? { id, source, target, items: [], rolledUp: false };
    if (source !== from || target !== to) flow.rolledUp = true;
    if (item && !flow.items.some((existing) => JSON.stringify(existing) === JSON.stringify(item))) {
      flow.items.push(item);
    }
    flows.set(id, flow);
  };

  for (const [id, { node }] of flat) {
    for (const entry of rolesById.get(node.role)?.collaborates ?? []) {
      for (const other of nodesByRole.get(entry.role) ?? []) {
        if (entry.gives) add(id, other, entry.gives);
        if (entry.receives) add(other, id, entry.receives);
        if (!entry.gives && !entry.receives) {
          const source = shownOf(id);
          const target = shownOf(other);
          // Plain "works with": one flow, not one per direction.
          if (!flows.has(`${target}~>${source}`)) add(id, other, undefined);
        }
      }
    }
  }
  return [...flows.values()];
}

/** Picks the best available text for a language, falling back to ko, en, then any. */
export function pickText(text: LocalizedText | undefined, lang: string): string {
  if (!text) return "";
  return text[lang] ?? text.ko ?? text.en ?? Object.values(text)[0] ?? "";
}
