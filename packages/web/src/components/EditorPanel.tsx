import {
  addNode,
  allNodeIds,
  findNode,
  moveNode,
  pickText,
  removeNode,
  reorderNode,
  subtreeIds,
  updateNode,
} from "@gamedev-org-kit/core";
import type { Org } from "@gamedev-org-kit/schema";
import { type ReactNode, useState } from "react";
import { rolesById } from "../data";
import { disciplineColor, disciplineLabel } from "../disciplines";
import { useDocs } from "../docStore";
import { useView } from "../store";
import { RolePicker } from "./RolePicker";

const nodeName = (org: Org, nodeId: string) => {
  const node = findNode(org, nodeId)?.node;
  if (!node) return nodeId;
  return pickText(node.label, "ko") || pickText(rolesById.get(node.role)?.name, "ko") || node.role;
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="block space-y-1">
      <span className="text-xs font-semibold text-slate-500">{label}</span>
      {children}
    </div>
  );
}

const inputClass =
  "w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-slate-400 focus:outline-none";

function NodeEditor({ org, nodeId }: { org: Org; nodeId: string }) {
  const apply = useDocs((s) => s.apply);
  const { selectRole, collapsed, setCollapsed } = useView();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string>();

  const located = findNode(org, nodeId);
  if (!located) return null;
  const { node, parent, siblings, index } = located;
  const role = rolesById.get(node.role);

  const edit = (fn: (current: Org) => Org) => {
    try {
      setError(undefined);
      apply(org.id, fn);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const blocked = subtreeIds(org, nodeId);
  const parentOptions = allNodeIds(org).filter((id) => !blocked.has(id));
  const isLastRoot = parent === null && org.nodes.length === 1;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <span
            className="rounded-full px-2 py-0.5 text-xs font-medium text-white"
            style={{ backgroundColor: disciplineColor(role?.discipline) }}
          >
            {disciplineLabel(role?.discipline)}
          </span>
          <span className="text-xs text-slate-400">{node.id}</span>
        </div>
        <h3 className="text-lg font-semibold text-slate-900">{nodeName(org, nodeId)}</h3>
        <p className="text-sm text-slate-600">{pickText(role?.summary, "ko")}</p>
      </div>

      <Field label="역할">
        <select
          value={node.role}
          onChange={(e) => edit((o) => updateNode(o, nodeId, { role: e.target.value }))}
          className={inputClass}
          aria-label="역할"
        >
          {[...rolesById.values()].map((r) => (
            <option key={r.id} value={r.id}>
              {pickText(r.name, "ko")}
              {r.isGroup ? " (팀)" : ""}
            </option>
          ))}
        </select>
      </Field>

      <Field label="표시 이름 (비우면 역할 이름)">
        <input
          type="text"
          value={node.label?.ko ?? ""}
          placeholder={pickText(role?.name, "ko")}
          onChange={(e) =>
            edit((o) =>
              updateNode(o, nodeId, {
                label: e.target.value ? { ...node.label, ko: e.target.value } : null,
              }),
            )
          }
          className={inputClass}
          aria-label="표시 이름"
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="보기 수준">
          <select
            value={node.level}
            onChange={(e) =>
              edit((o) => updateNode(o, nodeId, { level: e.target.value as "simple" | "detailed" }))
            }
            className={inputClass}
            aria-label="보기 수준"
          >
            <option value="simple">간편 + 세부</option>
            <option value="detailed">세부에서만</option>
          </select>
        </Field>
        <Field label="인원 수">
          <input
            type="number"
            min={0}
            value={node.headcount ?? ""}
            onChange={(e) =>
              edit((o) =>
                updateNode(o, nodeId, {
                  headcount: e.target.value === "" ? null : Number(e.target.value),
                }),
              )
            }
            className={inputClass}
            aria-label="인원 수"
          />
        </Field>
      </div>

      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={node.optional ?? false}
          onChange={(e) => edit((o) => updateNode(o, nodeId, { optional: e.target.checked }))}
        />
        선택 직군 (일부 회사·규모에만 있음)
      </label>

      <Field label="메모">
        <textarea
          value={node.notes?.ko ?? ""}
          rows={2}
          onChange={(e) =>
            edit((o) =>
              updateNode(o, nodeId, {
                notes: e.target.value ? { ...node.notes, ko: e.target.value } : null,
              }),
            )
          }
          className={inputClass}
          aria-label="메모"
        />
      </Field>

      <Field label="상위 노드">
        <select
          value={parent?.id ?? ""}
          onChange={(e) => edit((o) => moveNode(o, nodeId, e.target.value || null))}
          className={inputClass}
          aria-label="상위 노드"
        >
          <option value="">(최상위)</option>
          {parentOptions.map((id) => (
            <option key={id} value={id}>
              {nodeName(org, id)}
            </option>
          ))}
        </select>
      </Field>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => edit((o) => reorderNode(o, nodeId, -1))}
          className="rounded-md border border-slate-200 px-2.5 py-1 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40"
        >
          ↑ 위로
        </button>
        <button
          type="button"
          disabled={index === siblings.length - 1}
          onClick={() => edit((o) => reorderNode(o, nodeId, 1))}
          className="rounded-md border border-slate-200 px-2.5 py-1 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40"
        >
          ↓ 아래로
        </button>
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="rounded-md bg-slate-900 px-2.5 py-1 text-sm font-medium text-white hover:bg-slate-700"
        >
          + 하위 추가
        </button>
        <button
          type="button"
          disabled={isLastRoot}
          title={isLastRoot ? "조직도에는 최상위 노드가 하나 이상 있어야 해요" : undefined}
          onClick={() => {
            const count = subtreeIds(org, nodeId).size;
            const message =
              count > 1
                ? `"${nodeName(org, nodeId)}"와 하위 ${count - 1}개 노드를 삭제할까요?`
                : `"${nodeName(org, nodeId)}"를 삭제할까요?`;
            if (!window.confirm(message)) return;
            edit((o) => removeNode(o, nodeId));
            selectRole(undefined);
          }}
          className="ml-auto rounded-md px-2.5 py-1 text-sm text-red-600 hover:bg-red-50 disabled:opacity-40"
        >
          삭제
        </button>
      </div>

      {picking ? (
        <RolePicker
          onCancel={() => setPicking(false)}
          onPick={(roleId) => {
            let added: string | undefined;
            edit((o) => {
              const result = addNode(o, nodeId, { role: roleId });
              added = result.nodeId;
              return result.org;
            });
            setPicking(false);
            if (collapsed.has(nodeId)) setCollapsed([...collapsed].filter((id) => id !== nodeId));
            if (added) selectRole(roleId, added);
          }}
        />
      ) : null}

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </div>
  );
}

function DocEditor({ org }: { org: Org }) {
  const apply = useDocs((s) => s.apply);
  const selectRole = useView((s) => s.selectRole);
  const [picking, setPicking] = useState(false);

  return (
    <div className="space-y-5">
      <Field label="조직도 이름">
        <input
          type="text"
          value={org.name.ko ?? ""}
          onChange={(e) =>
            apply(org.id, (o) => ({ ...o, name: { ...o.name, ko: e.target.value || o.id } }))
          }
          className={inputClass}
          aria-label="조직도 이름"
        />
      </Field>
      <p className="text-sm leading-relaxed text-slate-600">
        노드를 클릭하면 역할, 표시 이름, 수준, 인원 수를 고치거나 하위 노드를 추가할 수 있어요. 변경
        사항은 이 브라우저에 자동 저장되지만, 다른 기기에서 열거나 오래 보관하려면 저장(Ctrl+S)으로
        YAML 파일을 남겨 두세요.
      </p>
      <button
        type="button"
        onClick={() => setPicking(true)}
        className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
      >
        + 최상위 노드 추가
      </button>
      {picking ? (
        <RolePicker
          onCancel={() => setPicking(false)}
          onPick={(roleId) => {
            let added: string | undefined;
            apply(org.id, (o) => {
              const result = addNode(o, null, { role: roleId });
              added = result.nodeId;
              return result.org;
            });
            setPicking(false);
            if (added) selectRole(roleId, added);
          }}
        />
      ) : null}
    </div>
  );
}

/** Right-hand panel in edit mode: the selected node, or chart-level settings. */
export function EditorPanel({ org }: { org: Org }) {
  const { selectedNodeId, selectRole } = useView();
  const selected = selectedNodeId && findNode(org, selectedNodeId) ? selectedNodeId : undefined;

  return (
    <aside className="flex h-full w-full flex-col overflow-y-auto border-l border-slate-200 bg-slate-50 md:w-96">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
        <h2 className="text-sm font-semibold text-slate-700">
          {selected ? "노드 편집" : "조직도 편집"}
        </h2>
        {selected ? (
          <button
            type="button"
            onClick={() => selectRole(undefined)}
            className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
            aria-label="선택 해제"
          >
            ✕
          </button>
        ) : null}
      </header>
      <div className="px-5 py-5">
        {selected ? (
          <NodeEditor key={selected} org={org} nodeId={selected} />
        ) : (
          <DocEditor org={org} />
        )}
      </div>
    </aside>
  );
}
