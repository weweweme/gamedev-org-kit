import type { Discipline, LocalizedText, Org, OrgNode, Role } from "@gamedev-org-kit/schema";

/**
 * Turns an org chart tree into a flat list of visible nodes and parent→child edges
 * for a given detail level and variant. Pure function: no layout, no UI.
 */

export type DetailLevel = "simple" | "detailed";

export interface OrgViewOptions {
  detail: DetailLevel;
  /** Variant id from org.variants; undefined = the base structure. */
  variantId?: string | undefined;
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
  /** Number of visible children. */
  childCount: number;
}

export interface OrgViewEdge {
  id: string;
  source: string;
  target: string;
}

export interface OrgView {
  nodes: OrgViewNode[];
  edges: OrgViewEdge[];
}

interface FlatNode {
  node: OrgNode;
  parentId: string | null;
  order: number;
}

export function buildOrgView(
  org: Org,
  rolesById: ReadonlyMap<string, Role>,
  { detail, variantId }: OrgViewOptions,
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

  const nodes: OrgViewNode[] = visibleIds.map((id) => {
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
    };
  });

  const edges: OrgViewEdge[] = [];
  for (const [id, parent] of parentById) {
    if (parent !== null) edges.push({ id: `${parent}->${id}`, source: parent, target: id });
  }

  return { nodes, edges };
}

/** Picks the best available text for a language, falling back to ko, en, then any. */
export function pickText(text: LocalizedText | undefined, lang: string): string {
  if (!text) return "";
  return text[lang] ?? text.ko ?? text.en ?? Object.values(text)[0] ?? "";
}
