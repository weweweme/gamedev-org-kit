import { findNode } from "@gamedev-org-kit/core";
import type { Org } from "@gamedev-org-kit/schema";
import { useT } from "../../i18n";
import { useView } from "../../store";
import { DocEditor } from "./DocEditor";
import { NodeEditor } from "./NodeEditor";

/** Right-hand panel in edit mode: the selected node, or chart-level settings. */
export function EditorPanel({ org }: { org: Org }) {
  const { t } = useT();
  const { selectedNodeId, selectRole } = useView();
  const selected = selectedNodeId && findNode(org, selectedNodeId) ? selectedNodeId : undefined;

  return (
    <aside className="flex h-full w-full flex-col overflow-y-auto border-l border-slate-200 bg-slate-50 md:w-96">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
        <h2 className="text-sm font-semibold text-slate-700">
          {selected ? t("editor.editNode") : t("editor.editChart")}
        </h2>
        {selected ? (
          <button
            type="button"
            onClick={() => selectRole(undefined)}
            className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
            aria-label={t("editor.deselect")}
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
