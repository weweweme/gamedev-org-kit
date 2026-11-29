import { pickText } from "@gamedev-org-kit/core";
import {
  Background,
  Controls,
  type Edge,
  MarkerType,
  MiniMap,
  type NodeTypes,
  Panel,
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

const FLOW_COLOR = "#4f46e5";

export function OrgChart() {
  const { t, lang } = useT();
  const { query, selectedNodeId, selectRole, showFlows } = useView();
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

  // Collaboration flows: faint when nothing is selected; with a selection, that node's flows
  // stand out with what passes along them, and the rest fade.
  const flowEdges: Edge[] = useMemo(() => {
    if (!showFlows) return [];
    const focus = selectedNodeId && view.nodes.some((n) => n.id === selectedNodeId);
    return view.flows.map((flow) => {
      const active = focus && (flow.source === selectedNodeId || flow.target === selectedNodeId);
      const opacity = focus ? (active ? 1 : 0.08) : 0.5;
      // Rolled-up flows can carry many items; keep the label short (the role panel has the rest).
      const items = flow.items.map((item) => pickText(item, lang));
      const label = !active
        ? undefined
        : items.length > 2
          ? `${items[0]} ${t("toolbar.flowMore", { count: items.length - 1 })}`
          : items.join(" · ");
      return {
        id: `flow:${flow.id}`,
        source: flow.source,
        target: flow.target,
        type: "default",
        style: {
          stroke: FLOW_COLOR,
          strokeWidth: active ? 2 : 1.25,
          strokeDasharray: flow.rolledUp ? "2 4" : "6 4",
          opacity,
        },
        markerEnd: { type: MarkerType.ArrowClosed, color: FLOW_COLOR, width: 16, height: 16 },
        ...(label
          ? {
              label,
              labelStyle: { fill: "#1e1b4b", fontSize: 11, fontWeight: 500 },
              labelBgStyle: { fill: "#eef2ff", stroke: "#c7d2fe" },
              labelBgPadding: [6, 3] as [number, number],
              labelBgBorderRadius: 4,
            }
          : {}),
      } satisfies Edge;
    });
  }, [showFlows, view, selectedNodeId, lang, t]);

  return (
    <ReactFlow<FlowNode>
      nodes={nodes}
      edges={showFlows ? [...edges, ...flowEdges] : edges}
      nodeTypes={nodeTypes}
      onNodeClick={(_, node) => {
        if (node.type === "role") selectRole(node.data.roleId, node.id);
      }}
      onPaneClick={() => selectRole(undefined)}
      minZoom={0.2}
      maxZoom={1.5}
    >
      <Background gap={24} color="#e2e8f0" />
      {showFlows ? (
        <Panel position="top-left">
          <p className="rounded-md bg-white/90 px-2.5 py-1 text-xs text-indigo-800 shadow-sm ring-1 ring-indigo-100">
            {view.flows.length ? t("toolbar.flowsHint") : t("toolbar.flowsNone")}
          </p>
        </Panel>
      ) : null}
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
