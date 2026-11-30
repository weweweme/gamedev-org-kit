import { findNode, moveNode, pickText, subtreeIds } from "@gamedev-org-kit/core";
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
import { useCurrentOrg, useEditing } from "../currentOrg";
import { disciplineColor } from "../disciplines";
import { useDocs } from "../docStore";
import { exportOrgChart } from "../exportImage";
import { useT } from "../i18n";
import { layoutOrg, NODE_HEIGHT, NODE_WIDTH, ROOT_ID, ROOT_WIDTH } from "../layout";
import { useView } from "../store";
import { useOrgViews } from "../useOrgView";
import { ExportMenu } from "./ExportMenu";
import { type RoleFlowNode, RoleNode } from "./RoleNode";
import { type RootFlowNode, RootNode } from "./RootNode";

type FlowNode = RoleFlowNode | RootFlowNode;

interface DragState {
  nodeId: string;
  position: { x: number; y: number };
  /** Nodes it may not be dropped on: itself, its descendants, and its current parent. */
  blocked: ReadonlySet<string>;
  /** Valid drop target under the pointer (ROOT_ID = top level). */
  targetId: string | undefined;
}

const nodeTypes: NodeTypes = { role: RoleNode, root: RootNode };

const edgeStyle = { stroke: "#cbd5e1", strokeWidth: 1.5 };

const FLOW_COLOR = "#4f46e5";

export function OrgChart() {
  const { t, lang } = useT();
  const { query, selectedNodeId, selectRole, showFlows, setNotice } = useView();
  const { org } = useCurrentOrg();
  const editing = useEditing();
  const applyEdit = useDocs((s) => s.apply);
  const { fitView, getNodes, getNodesBounds } = useReactFlow();
  const [drag, setDrag] = useState<DragState>();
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
      data: {
        label: pickText(org?.name, lang) || "Studio",
        dropTarget: drag?.targetId === ROOT_ID,
      },
      draggable: false,
      selectable: false,
    };
    const searching = query.trim().length > 0;
    const roleNodes: RoleFlowNode[] = view.nodes
      .filter((node) => positions.has(node.id))
      .map((node) => ({
        id: node.id,
        type: "role",
        position:
          drag?.nodeId === node.id ? drag.position : (positions.get(node.id) ?? { x: 0, y: 0 }),
        data: {
          ...node,
          selected: node.id === selectedNodeId,
          search: searching ? (matchSet.has(node.id) ? "match" : "dim") : undefined,
          drag:
            drag?.targetId === node.id
              ? "target"
              : drag?.nodeId === node.id
                ? "dragging"
                : undefined,
        },
        draggable: editing,
        connectable: false,
      }));
    return [root, ...roleNodes];
  }, [view, positions, selectedNodeId, org, query, matchSet, lang, drag, editing]);

  // Edit mode: drop a node on another node to make it that node's child, or on the studio
  // node to make it top level. Anywhere else, it snaps back.
  const startDrag = (nodeId: string, position: { x: number; y: number }) => {
    if (!org) return;
    const parentId = findNode(org, nodeId)?.parent?.id ?? ROOT_ID;
    setDrag({
      nodeId,
      position,
      blocked: new Set([...subtreeIds(org, nodeId), parentId]),
      targetId: undefined,
    });
  };
  // The drop target is the card under the dragged card's center, hit-tested against the
  // laid-out positions we render (not the pointer event), so it matches what is on screen.
  const updateDrag = (nodeId: string, position: { x: number; y: number }) => {
    const cx = position.x + NODE_WIDTH / 2;
    const cy = position.y + NODE_HEIGHT / 2;
    let targetId: string | undefined;
    for (const [id, at] of positions) {
      const width = id === ROOT_ID ? ROOT_WIDTH : NODE_WIDTH;
      const hit = cx >= at.x && cx <= at.x + width && cy >= at.y && cy <= at.y + NODE_HEIGHT;
      if (hit && id !== nodeId) {
        targetId = id;
        if (id !== ROOT_ID) break; // a role card wins over the studio node
      }
    }
    setDrag((current) => {
      if (!current || current.nodeId !== nodeId) return current;
      const allowed = targetId && !current.blocked.has(targetId) ? targetId : undefined;
      return { ...current, position, targetId: allowed };
    });
  };

  const finishDrag = () => {
    const done = drag;
    setDrag(undefined);
    if (!org || !done?.targetId) return;
    const newParent = done.targetId === ROOT_ID ? null : done.targetId;
    try {
      applyEdit(org.id, (current) => moveNode(current, done.nodeId, newParent));
      // Keep the moved node in sight: open the new parent if it was folded, and select it.
      const { collapsed, setCollapsed } = useView.getState();
      if (newParent && collapsed.has(newParent)) {
        setCollapsed([...collapsed].filter((id) => id !== newParent));
      }
      const roleId = view.nodes.find((n) => n.id === done.nodeId)?.roleId;
      if (roleId) selectRole(roleId, done.nodeId);
      const name = (id: string) => pickText(view.nodes.find((n) => n.id === id)?.label, lang) || id;
      setNotice({
        kind: "success",
        title:
          newParent === null
            ? t("editor.movedTop", { node: name(done.nodeId) })
            : t("editor.moved", { node: name(done.nodeId), parent: name(newParent) }),
      });
    } catch (error) {
      setNotice({ kind: "error", title: error instanceof Error ? error.message : String(error) });
    }
  };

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
      nodeDragThreshold={4}
      onNodeDragStart={(_, node) => startDrag(node.id, node.position)}
      onNodeDrag={(_, node) => updateDrag(node.id, node.position)}
      onNodeDragStop={finishDrag}
      onNodeClick={(_, node) => {
        if (node.type === "role") selectRole(node.data.roleId, node.id);
      }}
      onPaneClick={() => selectRole(undefined)}
      minZoom={0.2}
      maxZoom={1.5}
    >
      <Background gap={24} color="#e2e8f0" />
      <Panel position="top-right">
        <ExportMenu
          onExport={(format) =>
            exportOrgChart(
              getNodesBounds(getNodes()),
              format,
              pickText(org?.name, lang) || "org-chart",
            )
          }
        />
      </Panel>
      {showFlows || editing ? (
        <Panel position="top-left" className="space-y-1">
          {editing ? (
            <p className="rounded-md bg-white/90 px-2.5 py-1 text-xs text-slate-700 shadow-sm ring-1 ring-slate-200">
              {t("editor.dragHint")}
            </p>
          ) : null}
          {showFlows ? (
            <p className="rounded-md bg-white/90 px-2.5 py-1 text-xs text-indigo-800 shadow-sm ring-1 ring-indigo-100">
              {view.flows.length ? t("toolbar.flowsHint") : t("toolbar.flowsNone")}
            </p>
          ) : null}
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
