import { pickText } from "@gamedev-org-kit/core";
import {
  Background,
  Controls,
  type Edge,
  MiniMap,
  type NodeTypes,
  ReactFlow,
  useReactFlow,
} from "@xyflow/react";
import { useEffect, useMemo, useState } from "react";
import { useCurrentOrg } from "../currentOrg";
import { disciplineColor } from "../disciplines";
import { useT } from "../i18n";
import { layoutOrg, ROOT_ID } from "../layout";
import { useView } from "../store";
import { useOrgViews } from "../useOrgView";
import { type RoleFlowNode, RoleNode } from "./RoleNode";
import { type RootFlowNode, RootNode } from "./RootNode";

type FlowNode = RoleFlowNode | RootFlowNode;

const nodeTypes: NodeTypes = { role: RoleNode, root: RootNode };

const edgeStyle = { stroke: "#cbd5e1", strokeWidth: 1.5 };

export function OrgChart() {
  const { lang } = useT();
  const { query, selectedNodeId, selectRole } = useView();
  const { org } = useCurrentOrg();
  const { fitView } = useReactFlow();
  const { view, matchIds } = useOrgViews();

  const [positions, setPositions] = useState<Map<string, { x: number; y: number }>>(new Map());

  useEffect(() => {
    let cancelled = false;
    layoutOrg(view).then((next) => {
      if (!cancelled) setPositions(next);
    });
    return () => {
      cancelled = true;
    };
  }, [view]);

  // Fit to search matches when there are any, else to the whole chart.
  const matchKey = matchIds.join(",");
  useEffect(() => {
    if (positions.size === 0) return;
    const ids = matchKey ? matchKey.split(",") : [];
    const frame = requestAnimationFrame(() => {
      if (ids.length > 0) {
        fitView({ nodes: ids.map((id) => ({ id })), padding: 0.4, maxZoom: 1, duration: 300 });
      } else {
        fitView({ padding: 0.08, maxZoom: 1, duration: 300 });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [positions, matchKey, fitView]);

  const matchSet = useMemo(() => new Set(matchIds), [matchIds]);

  const nodes: FlowNode[] = useMemo(() => {
    if (positions.size === 0) return [];
    const root: RootFlowNode = {
      id: ROOT_ID,
      type: "root",
      position: positions.get(ROOT_ID) ?? { x: 0, y: 0 },
      data: { label: pickText(org?.name, lang) || "Studio" },
      draggable: false,
      selectable: false,
    };
    const searching = query.trim().length > 0;
    const roleNodes: RoleFlowNode[] = view.nodes
      .filter((node) => positions.has(node.id))
      .map((node) => ({
        id: node.id,
        type: "role",
        position: positions.get(node.id) ?? { x: 0, y: 0 },
        data: {
          ...node,
          selected: node.id === selectedNodeId,
          search: searching ? (matchSet.has(node.id) ? "match" : "dim") : undefined,
        },
        draggable: false,
        connectable: false,
      }));
    return [root, ...roleNodes];
  }, [view, positions, selectedNodeId, org, query, matchSet, lang]);

  const edges: Edge[] = useMemo(
    () => [
      ...view.nodes
        .filter((node) => node.depth === 0)
        .map((node) => ({
          id: `${ROOT_ID}->${node.id}`,
          source: ROOT_ID,
          target: node.id,
          type: "smoothstep",
          style: edgeStyle,
        })),
      ...view.edges.map((edge) => ({ ...edge, type: "smoothstep", style: edgeStyle })),
    ],
    [view],
  );

  return (
    <ReactFlow<FlowNode>
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodeClick={(_, node) => {
        if (node.type === "role") selectRole(node.data.roleId, node.id);
      }}
      onPaneClick={() => selectRole(undefined)}
      minZoom={0.2}
      maxZoom={1.5}
    >
      <Background gap={24} color="#e2e8f0" />
      <Controls showInteractive={false} />
      <MiniMap<FlowNode>
        pannable
        zoomable
        nodeColor={(node) =>
          node.type === "role" ? disciplineColor(node.data.discipline) : "#0f172a"
        }
        className="!hidden md:!block"
      />
    </ReactFlow>
  );
}
