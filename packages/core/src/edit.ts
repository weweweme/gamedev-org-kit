import type { LocalizedText, Org, OrgNode, Person } from "@gamedev-org-kit/schema";

/**
 * Pure editing operations on an org chart. Every function returns a new Org and
 * never mutates its input, so callers can keep history for undo/redo.
 */

export interface NodeLocation {
  node: OrgNode;
  parent: OrgNode | null;
  siblings: OrgNode[];
  index: number;
}

/** Fields an editor may change. `null` removes an optional field. */
export interface NodePatch {
  role?: string;
  label?: LocalizedText | null;
  level?: OrgNode["level"];
  optional?: boolean;
  headcount?: number | null;
  alsoCovers?: string[] | null;
  people?: Person[] | null;
  notes?: LocalizedText | null;
}

export interface NewNode {
  role: string;
  level?: OrgNode["level"];
  label?: LocalizedText;
}

const clone = <T>(value: T): T => structuredClone(value);

function locate(
  nodes: OrgNode[],
  nodeId: string,
  parent: OrgNode | null = null,
): NodeLocation | null {
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index] as OrgNode;
    if (node.id === nodeId) return { node, parent, siblings: nodes, index };
    const found = locate(node.children ?? [], nodeId, node);
    if (found) return found;
  }
  return null;
}

export function findNode(org: Org, nodeId: string): NodeLocation | null {
  return locate(org.nodes, nodeId);
}

/** Every node id in the chart, depth first. */
export function allNodeIds(org: Org): string[] {
  const ids: string[] = [];
  const walk = (nodes: OrgNode[]) => {
    for (const node of nodes) {
      ids.push(node.id);
      walk(node.children ?? []);
    }
  };
  walk(org.nodes);
  return ids;
}

/** The node and all of its descendants. */
export function subtreeIds(org: Org, nodeId: string): Set<string> {
  const found = findNode(org, nodeId);
  const ids = new Set<string>();
  const walk = (node: OrgNode) => {
    ids.add(node.id);
    for (const child of node.children ?? []) walk(child);
  };
  if (found) walk(found.node);
  return ids;
}

/** A node id derived from `base` that is not used yet: base, base-2, base-3, ... */
export function uniqueNodeId(org: Org, base: string): string {
  const used = new Set(allNodeIds(org));
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

function setChildren(node: OrgNode, children: OrgNode[]) {
  if (children.length > 0) node.children = children;
  else delete node.children;
}

/**
 * Adds a node under `parentId` (or at the top level when null).
 * New nodes default to "simple" at the top level and "detailed" below it.
 */
export function addNode(
  org: Org,
  parentId: string | null,
  input: NewNode,
): { org: Org; nodeId: string } {
  const next = clone(org);
  const nodeId = uniqueNodeId(next, input.role);
  const node: OrgNode = {
    id: nodeId,
    role: input.role,
    level: input.level ?? (parentId === null ? "simple" : "detailed"),
    ...(input.label ? { label: input.label } : {}),
  };

  if (parentId === null) {
    next.nodes.push(node);
  } else {
    const parent = findNode(next, parentId);
    if (!parent) throw new Error(`Node "${parentId}" not found`);
    setChildren(parent.node, [...(parent.node.children ?? []), node]);
  }
  return { org: next, nodeId };
}

/** Removes a node and its subtree, and drops variant overrides that point at removed nodes. */
export function removeNode(org: Org, nodeId: string): Org {
  const next = clone(org);
  const found = findNode(next, nodeId);
  if (!found) throw new Error(`Node "${nodeId}" not found`);
  if (found.parent === null && next.nodes.length === 1) {
    throw new Error("An org chart needs at least one top-level node");
  }

  const removed = subtreeIds(next, nodeId);
  found.siblings.splice(found.index, 1);
  if (found.parent) setChildren(found.parent, found.siblings);

  if (next.variants) {
    for (const variant of next.variants) {
      for (const [key, value] of Object.entries(variant.parentOverrides)) {
        if (removed.has(key) || (value !== null && removed.has(value))) {
          delete variant.parentOverrides[key];
        }
      }
    }
  }
  return next;
}

/** Moves a node (with its subtree) under a new parent, appended last. */
export function moveNode(org: Org, nodeId: string, newParentId: string | null): Org {
  if (newParentId !== null && subtreeIds(org, nodeId).has(newParentId)) {
    throw new Error("Cannot move a node into itself or its descendants");
  }
  const next = clone(org);
  const found = findNode(next, nodeId);
  if (!found) throw new Error(`Node "${nodeId}" not found`);
  if (found.parent === null && next.nodes.length === 1 && newParentId !== null) {
    throw new Error("An org chart needs at least one top-level node");
  }

  found.siblings.splice(found.index, 1);
  if (found.parent) setChildren(found.parent, found.siblings);

  if (newParentId === null) {
    next.nodes.push(found.node);
  } else {
    const parent = findNode(next, newParentId);
    if (!parent) throw new Error(`Node "${newParentId}" not found`);
    setChildren(parent.node, [...(parent.node.children ?? []), found.node]);
  }
  return next;
}

/** Moves a node one step up (-1) or down (+1) among its siblings. No-op at the ends. */
export function reorderNode(org: Org, nodeId: string, delta: -1 | 1): Org {
  const next = clone(org);
  const found = findNode(next, nodeId);
  if (!found) throw new Error(`Node "${nodeId}" not found`);
  const target = found.index + delta;
  if (target < 0 || target >= found.siblings.length) return org;
  const [node] = found.siblings.splice(found.index, 1);
  found.siblings.splice(target, 0, node as OrgNode);
  return next;
}

/** Updates editable fields of a node. */
export function updateNode(org: Org, nodeId: string, patch: NodePatch): Org {
  const next = clone(org);
  const found = findNode(next, nodeId);
  if (!found) throw new Error(`Node "${nodeId}" not found`);
  const node = found.node;

  if (patch.role !== undefined) node.role = patch.role;
  if (patch.level !== undefined) node.level = patch.level;
  if (patch.optional !== undefined) {
    if (patch.optional) node.optional = true;
    else delete node.optional;
  }
  if (patch.label !== undefined) {
    if (patch.label === null || Object.keys(patch.label).length === 0) delete node.label;
    else node.label = patch.label;
  }
  if (patch.notes !== undefined) {
    if (patch.notes === null || Object.keys(patch.notes).length === 0) delete node.notes;
    else node.notes = patch.notes;
  }
  if (patch.alsoCovers !== undefined) {
    // Unique, never the node's own role; an empty list removes the field.
    const covers = [...new Set(patch.alsoCovers ?? [])].filter((id) => id !== node.role);
    if (covers.length) node.alsoCovers = covers;
    else delete node.alsoCovers;
  }
  if (patch.people !== undefined) {
    // Names are kept as typed (the editor tidies them on blur); an empty title is dropped,
    // and an empty list removes the field.
    const people = (patch.people ?? []).map(({ name, title }) =>
      title ? { name, title } : { name },
    );
    if (people.length) node.people = people;
    else delete node.people;
  }
  if (patch.headcount !== undefined) {
    if (patch.headcount === null) delete node.headcount;
    else node.headcount = Math.max(0, Math.floor(patch.headcount));
  }
  return next;
}

/** A user-owned copy of a template with a new id and name. Sources are kept for attribution. */
export function copyOrg(template: Org, id: string, name: LocalizedText): Org {
  const next = clone(template);
  next.id = id;
  next.name = name;
  return next;
}

/** A minimal chart with a single producer node, so it is valid from the start. */
export function createBlankOrg(id: string, name: LocalizedText): Org {
  return {
    schemaVersion: 1,
    id,
    name,
    nodes: [{ id: "producer", role: "producer", level: "simple" }],
  };
}
