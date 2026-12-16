import type { OrgView } from "@gamedev-org-kit/core";
import type { ELK } from "elkjs/lib/elk-api";

export const NODE_WIDTH = 200;
export const NODE_HEIGHT = 56;

// The layout engine is the largest library here (about 1.6 MB), so it is loaded when the first
// chart is laid out, and runs in a worker so a big chart does not freeze the page.
let engine: Promise<ELK> | undefined;
function elk(): Promise<ELK> {
  engine ??= Promise.all([
    import("elkjs/lib/elk-api.js"),
    import("elkjs/lib/elk-worker.min.js?url"),
  ]).then(([api, worker]) => new api.default({ workerUrl: worker.default }));
  return engine;
}

export const ROOT_ID = "__root__";
export const ROOT_WIDTH = 160;

/**
 * Layered left-to-right layout. A synthetic root joins every top-level node
 * (development org and support teams) so the chart reads as one company.
 * Returns top-left positions keyed by node id, including ROOT_ID.
 */
export async function layoutOrg(view: OrgView): Promise<Map<string, { x: number; y: number }>> {
  const roots = view.nodes.filter((node) => node.depth === 0);
  const result = await (await elk()).layout({
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.layered.spacing.nodeNodeBetweenLayers": "64",
      "elk.spacing.nodeNode": "16",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
      "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
    },
    children: [
      { id: ROOT_ID, width: ROOT_WIDTH, height: NODE_HEIGHT },
      ...view.nodes.map((node) => ({ id: node.id, width: NODE_WIDTH, height: NODE_HEIGHT })),
    ],
    edges: [
      ...roots.map((node) => ({
        id: `${ROOT_ID}->${node.id}`,
        sources: [ROOT_ID],
        targets: [node.id],
      })),
      ...view.edges.map((edge) => ({
        id: edge.id,
        sources: [edge.source],
        targets: [edge.target],
      })),
    ],
  });

  return new Map(
    (result.children ?? []).map((child) => [child.id, { x: child.x ?? 0, y: child.y ?? 0 }]),
  );
}
