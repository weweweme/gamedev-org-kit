import type { DetailLevel } from "@gamedev-org-kit/core";
import { create } from "zustand";
import { orgs, processes } from "./data";

export type Tab = "org" | "process";

interface ViewState {
  tab: Tab;
  orgId: string;
  detail: DetailLevel;
  variantId: string | undefined;
  processId: string;
  /** Role shown in the side panel. */
  selectedRoleId: string | undefined;
  /** Org node that was clicked, for node-specific notes. */
  selectedNodeId: string | undefined;
  /** Org node ids whose descendants are hidden. */
  collapsed: ReadonlySet<string>;
  /** Org chart search text. */
  query: string;
  setTab: (tab: Tab) => void;
  setDetail: (detail: DetailLevel) => void;
  setVariant: (variantId: string | undefined) => void;
  setProcess: (processId: string) => void;
  selectRole: (roleId: string | undefined, nodeId?: string) => void;
  toggleCollapsed: (nodeId: string) => void;
  setCollapsed: (nodeIds: Iterable<string>) => void;
  setQuery: (query: string) => void;
}

export const useView = create<ViewState>((set) => ({
  tab: "org",
  orgId: orgs[0]?.id ?? "",
  detail: "simple",
  variantId: undefined,
  processId: processes.find((p) => p.id === "milestone")?.id ?? processes[0]?.id ?? "",
  selectedRoleId: undefined,
  selectedNodeId: undefined,
  collapsed: new Set(),
  query: "",
  setTab: (tab) => set({ tab }),
  setDetail: (detail) => set({ detail }),
  setVariant: (variantId) => set({ variantId }),
  setProcess: (processId) => set({ processId }),
  selectRole: (selectedRoleId, selectedNodeId) => set({ selectedRoleId, selectedNodeId }),
  toggleCollapsed: (nodeId) =>
    set(({ collapsed }) => {
      const next = new Set(collapsed);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return { collapsed: next };
    }),
  setCollapsed: (nodeIds) => set({ collapsed: new Set(nodeIds) }),
  setQuery: (query) => set({ query }),
}));
