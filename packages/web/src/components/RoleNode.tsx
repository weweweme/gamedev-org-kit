import { type OrgViewNode, pickText } from "@gamedev-org-kit/core";
import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import { disciplineColor, disciplineLabel } from "../disciplines";
import { useT } from "../i18n";
import { NODE_HEIGHT, NODE_WIDTH } from "../layout";
import { useRoles } from "../roles";
import { useView } from "../store";

// Mapped type so the data satisfies React Flow's Record<string, unknown> constraint.
export type RoleNodeData = { [K in keyof OrgViewNode]: OrgViewNode[K] } & {
  selected: boolean;
  /** Search state: "match" highlights, "dim" fades, undefined = no search. */
  search: "match" | "dim" | undefined;
  /** Edit-mode drag: "target" = valid drop spot under the pointer, "dragging" = the moved node. */
  drag?: "target" | "dragging" | undefined;
};
export type RoleFlowNode = Node<RoleNodeData, "role">;

/**
 * People/headcount line: totals when descendants carry numbers, else this position's own.
 * With assignments it reads "assigned/headcount"; `short` marks fewer people than headcount.
 */
function staffing(
  data: RoleNodeData,
): { kind: "total" | "own"; assigned: number; headcount: number | undefined } | undefined {
  const own = { assigned: data.people.length, headcount: data.headcount };
  const hasTotals =
    data.totalHeadcount > (data.headcount ?? 0) || data.totalPeople > data.people.length;
  if (hasTotals) {
    return {
      kind: "total",
      assigned: data.totalPeople,
      headcount: data.totalHeadcount > 0 ? data.totalHeadcount : undefined,
    };
  }
  if (own.assigned === 0 && own.headcount === undefined) return undefined;
  return { kind: "own", ...own };
}

export function RoleNode({ id, data }: NodeProps<RoleFlowNode>) {
  const { t, lang } = useT();
  const toggleCollapsed = useView((s) => s.toggleCollapsed);
  const color = disciplineColor(data.discipline);
  const highlighted = data.selected || data.search === "match";
  const staff = staffing(data);
  const short =
    staff !== undefined &&
    staff.assigned > 0 &&
    staff.headcount !== undefined &&
    staff.assigned < staff.headcount;
  const staffText = !staff
    ? ""
    : staff.assigned > 0 && staff.headcount !== undefined
      ? t(staff.kind === "total" ? "people.totalAssigned" : "people.assigned", {
          assigned: staff.assigned,
          count: staff.headcount,
        })
      : t(staff.kind === "total" ? "common.totalPeople" : "common.people", {
          count: staff.assigned || staff.headcount || 0,
        });
  const rolesById = useRoles();
  const names = data.people.map((p) => (p.title ? `${p.name} (${p.title})` : p.name)).join(", ");
  const hats = data.alsoCovers
    .map((roleId) => pickText(rolesById.get(roleId)?.name, lang) || roleId)
    .join(", ");
  const tooltip = [names, hats ? t("hats.tooltip", { roles: hats }) : ""]
    .filter(Boolean)
    .join("\n");

  return (
    <div
      className={[
        "relative flex h-full items-stretch overflow-hidden rounded-lg border bg-white text-left shadow-sm transition",
        data.optional ? "border-dashed" : "border-solid",
        highlighted ? "ring-2 ring-offset-1" : "hover:shadow-md",
        data.search === "dim" ? "opacity-35" : "",
        data.drag === "target"
          ? "!border-indigo-500 bg-indigo-50 ring-2 ring-indigo-400 ring-offset-2"
          : "",
        data.drag === "dragging" ? "opacity-70 shadow-lg" : "",
      ].join(" ")}
      title={tooltip || undefined}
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
          {pickText(data.label, lang)}
        </span>
        <span className="truncate text-xs text-slate-500">
          {disciplineLabel(data.discipline)}
          {data.optional ? ` · ${t("common.optional")}` : ""}
          {data.alsoCovers.length ? ` · ${t("hats.count", { count: data.alsoCovers.length })}` : ""}
          {staffText ? (
            <>
              {" · "}
              <span className={short ? "font-medium text-amber-700" : undefined}>{staffText}</span>
            </>
          ) : null}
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
            // The "+N" of a folded node is information; the plain collapse toggle is not.
            data.collapsed ? "" : "export-hide",
            data.collapsed
              ? "border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200"
              : "border-slate-100 text-slate-400 hover:bg-slate-50 hover:text-slate-700",
          ].join(" ")}
          aria-label={data.collapsed ? t("node.expand") : t("node.collapse")}
          title={
            data.collapsed
              ? t("node.expandCount", { count: data.descendantCount })
              : t("node.collapse")
          }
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
