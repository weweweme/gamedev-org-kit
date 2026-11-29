import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import { NODE_HEIGHT } from "../layout";

export type RootFlowNode = Node<{ label: string; dropTarget?: boolean }, "root">;

/** Synthetic company node that joins the development org and support teams. */
export function RootNode({ data }: NodeProps<RootFlowNode>) {
  return (
    <div
      className={[
        "flex items-center justify-center rounded-full bg-slate-900 px-4 text-sm font-medium text-white shadow-sm",
        data.dropTarget ? "ring-2 ring-indigo-400 ring-offset-2" : "",
      ].join(" ")}
      style={{ width: 160, height: NODE_HEIGHT }}
    >
      <span className="truncate">{data.label}</span>
      <Handle
        type="source"
        position={Position.Right}
        className="!h-1 !w-1 !border-0 !bg-slate-300"
      />
    </div>
  );
}
