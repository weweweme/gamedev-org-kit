import { buildOrgView, pickText } from "@gamedev-org-kit/core";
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
import { orgs, rolesById } from "../data";
import { disciplineColor } from "../disciplines";
import { layoutOrg, ROOT_ID } from "../layout";
import { useView } from "../store";
import { type RoleFlowNode, RoleNode } from "./RoleNode";
import { type RootFlowNode, RootNode } from "./RootNode";

type FlowNode = RoleFlowNode | RootFlowNode;

const nodeTypes: NodeTypes = { role: RoleNode, root: RootNode };

const edgeStyle = { stroke: "#cbd5e1", strokeWidth: 1.5 };

export function OrgChart() {
  const { orgId, detail, variantId, selectedNodeId, selectRole } = useView();
  const org = orgs.find((o) => o.id === orgId);
  const { fitView } = useReactFlow();

  const view = useMemo(
    () => (org ? buildOrgView(org, rolesById, { detail, variantId }) : { nodes: [], edges: [] }),
    [org, detail, variantId],
  );

  const [positions, setPositions] = useState<Map<string, { x: number; y: number }>>(new Map());

  useEffect(() => {
    let cancelled = false;
    layoutOrg(view).then((next) => {
      if (cancelled) return;
      setPositions(next);
      requestAnimationFrame(() => fitView({ padding: 0.08, maxZoom: 1, duration: 300 }));
    });
    return () => {
      cancelled = true;
    };
  }, [view, fitView]);

  const nodes: FlowNode[] = useMemo(() => {
    if (positions.size === 0) return [];
    const root: RootFlowNode = {
      id: ROOT_ID,
      type: "root",
      position: positions.get(ROOT_ID) ?? { x: 0, y: 0 },
      data: { label: pickText(org?.name, "ko") || "Studio" },
      draggable: false,
      selectable: false,
    };
    const roleNodes: RoleFlowNode[] = view.nodes
      .filter((node) => positions.has(node.id))
      .map((node) => ({
        id: node.id,
        type: "role",
        position: positions.get(node.id) ?? { x: 0, y: 0 },
        data: { ...node, selected: node.id === selectedNodeId },
        draggable: false,
        connectable: false,
      }));
    return [root, ...roleNodes];
  }, [view, positions, selectedNodeId, org]);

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
