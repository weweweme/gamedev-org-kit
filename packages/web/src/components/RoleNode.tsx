import { type OrgViewNode, pickText } from "@gamedev-org-kit/core";
import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import { disciplineColor, disciplineLabel } from "../disciplines";
import { NODE_HEIGHT, NODE_WIDTH } from "../layout";

// Mapped type so the data satisfies React Flow's Record<string, unknown> constraint.
export type RoleNodeData = { [K in keyof OrgViewNode]: OrgViewNode[K] } & { selected: boolean };
export type RoleFlowNode = Node<RoleNodeData, "role">;

export function RoleNode({ data }: NodeProps<RoleFlowNode>) {
  const color = disciplineColor(data.discipline);
  return (
    <div
      className={[
        "flex h-full items-stretch overflow-hidden rounded-lg border bg-white text-left shadow-sm transition",
        data.optional ? "border-dashed" : "border-solid",
        data.selected ? "ring-2 ring-offset-1" : "hover:shadow-md",
      ].join(" ")}
      style={{
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        borderColor: data.selected ? color : "#e2e8f0",
        // ring color follows the discipline
        ["--tw-ring-color" as string]: color,
      }}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-1 !w-1 !border-0 !bg-slate-300"
      />
      <span className="w-1.5 shrink-0" style={{ backgroundColor: color }} />
      <span className="flex min-w-0 flex-1 flex-col justify-center px-3">
        <span
          className={`truncate text-sm ${data.isGroup ? "font-semibold text-slate-900" : "text-slate-800"}`}
        >
          {pickText(data.label, "ko")}
        </span>
        <span className="truncate text-xs text-slate-500">
          {disciplineLabel(data.discipline)}
          {data.isGroup ? " · 팀" : ""}
          {data.optional ? " · 선택" : ""}
          {data.childCount > 0 ? ` · ${data.childCount}` : ""}
        </span>
      </span>
      <Handle
        type="source"
        position={Position.Right}
        className="!h-1 !w-1 !border-0 !bg-slate-300"
      />
    </div>
  );
}
