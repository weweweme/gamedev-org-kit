import { type OrgViewNode, pickText } from "@gamedev-org-kit/core";
import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import { disciplineColor, disciplineLabel } from "../disciplines";
import { NODE_HEIGHT, NODE_WIDTH } from "../layout";
import { useView } from "../store";

// Mapped type so the data satisfies React Flow's Record<string, unknown> constraint.
export type RoleNodeData = { [K in keyof OrgViewNode]: OrgViewNode[K] } & {
  selected: boolean;
  /** Search state: "match" highlights, "dim" fades, undefined = no search. */
  search: "match" | "dim" | undefined;
};
export type RoleFlowNode = Node<RoleNodeData, "role">;

export function RoleNode({ id, data }: NodeProps<RoleFlowNode>) {
  const toggleCollapsed = useView((s) => s.toggleCollapsed);
  const color = disciplineColor(data.discipline);
  const highlighted = data.selected || data.search === "match";

  return (
    <div
      className={[
        "relative flex h-full items-stretch overflow-hidden rounded-lg border bg-white text-left shadow-sm transition",
        data.optional ? "border-dashed" : "border-solid",
        highlighted ? "ring-2 ring-offset-1" : "hover:shadow-md",
        data.search === "dim" ? "opacity-35" : "",
      ].join(" ")}
      style={{
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        borderColor: highlighted ? color : "#e2e8f0",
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
          {data.optional ? " · 선택" : ""}
          {data.childCount > 0 && data.totalHeadcount > 0
            ? ` · 총 ${data.totalHeadcount}명`
            : data.headcount !== undefined
              ? ` · ${data.headcount}명`
              : ""}
        </span>
      </span>
      {data.childCount > 0 ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            toggleCollapsed(id);
          }}
          className={[
            "nodrag flex w-11 shrink-0 items-center justify-center border-l text-xs font-medium",
            data.collapsed
              ? "border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200"
              : "border-slate-100 text-slate-400 hover:bg-slate-50 hover:text-slate-700",
          ].join(" ")}
          aria-label={data.collapsed ? "펼치기" : "접기"}
          title={data.collapsed ? `펼치기 (${data.descendantCount}개)` : "접기"}
        >
          {data.collapsed ? `+${data.descendantCount}` : "−"}
        </button>
      ) : null}
      <Handle
        type="source"
        position={Position.Right}
        className="!h-1 !w-1 !border-0 !bg-slate-300"
      />
    </div>
  );
}
