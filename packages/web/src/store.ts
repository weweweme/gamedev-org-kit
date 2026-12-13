import type { DetailLevel } from "@gamedev-org-kit/core";
import type { Discipline } from "@gamedev-org-kit/schema";
import { create } from "zustand";
import { defaultOrg, processes } from "./data";

export type Tab = "org" | "library" | "process" | "plan";
export type Mode = "view" | "edit";

export interface Notice {
  kind: "success" | "warning" | "error";
  title: string;
  details?: string[];
}

/** Library team filter: a team role id, NO_TEAM for roles without memberOf, or undefined for all. */
export const NO_TEAM = "__none__";

interface ViewState {
  tab: Tab;
  orgId: string;
  /** Edit mode applies only to user-owned charts. */
  mode: Mode;
  detail: DetailLevel;
  variantId: string | undefined;
  processId: string;
  /** Edit mode in the Process tab applies only to user-owned processes. */
  processMode: Mode;
  /** Org chart applied to the process view to find gaps (template or user doc id). */
  fitOrgId: string | undefined;
  /** Role shown in the side panel. */
  selectedRoleId: string | undefined;
  /** Org node that was clicked, for node-specific notes. */
  selectedNodeId: string | undefined;
  /** Org node ids whose descendants are hidden. */
  collapsed: ReadonlySet<string>;
  /** Org chart search text. */
  query: string;
  /** Draw collaboration flows (who hands what to whom) over the org chart. */
  showFlows: boolean;
  /** Message shown under the toolbar (file results, validation problems). */
  notice: Notice | undefined;
  /** Role library filters. */
  libraryQuery: string;
  libraryTeamId: string | undefined;
  libraryDisciplines: ReadonlySet<Discipline>;
  setTab: (tab: Tab) => void;
  /** Switches the chart and resets chart-specific view state. */
  setOrg: (orgId: string) => void;
  setMode: (mode: Mode) => void;
  setDetail: (detail: DetailLevel) => void;
  setVariant: (variantId: string | undefined) => void;
  setProcess: (processId: string) => void;
  setProcessMode: (mode: Mode) => void;
  setFitOrg: (orgId: string | undefined) => void;
  selectRole: (roleId: string | undefined, nodeId?: string) => void;
  toggleCollapsed: (nodeId: string) => void;
  setCollapsed: (nodeIds: Iterable<string>) => void;
  setQuery: (query: string) => void;
  setShowFlows: (showFlows: boolean) => void;
  setNotice: (notice: Notice | undefined) => void;
  setLibraryQuery: (query: string) => void;
  setLibraryTeam: (teamId: string | undefined) => void;
  toggleLibraryDiscipline: (discipline: Discipline) => void;
  clearLibraryFilters: () => void;
}

export const useView = create<ViewState>((set) => ({
  tab: "org",
  orgId: defaultOrg?.id ?? "",
  mode: "view",
  detail: "simple",
  variantId: undefined,
  processId: processes.find((p) => p.id === "milestone")?.id ?? processes[0]?.id ?? "",
  fitOrgId: undefined,
  processMode: "view",
  selectedRoleId: undefined,
  selectedNodeId: undefined,
  collapsed: new Set(),
  query: "",
  showFlows: false,
  notice: undefined,
  libraryQuery: "",
  libraryTeamId: undefined,
  libraryDisciplines: new Set(),
  setTab: (tab) => set({ tab }),
  setOrg: (orgId) =>
    set({
      orgId,
      variantId: undefined,
      collapsed: new Set(),
      selectedRoleId: undefined,
      selectedNodeId: undefined,
      query: "",
    }),
  setMode: (mode) =>
    set(mode === "edit" ? { mode, detail: "detailed", variantId: undefined } : { mode }),
  setDetail: (detail) => set({ detail }),
  setVariant: (variantId) => set({ variantId }),
  setProcess: (processId) => set({ processId }),
  setProcessMode: (processMode) => set({ processMode }),
  setFitOrg: (fitOrgId) => set({ fitOrgId }),
  setShowFlows: (showFlows) => set({ showFlows }),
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
  setNotice: (notice) => set({ notice }),
  setLibraryQuery: (libraryQuery) => set({ libraryQuery }),
  setLibraryTeam: (libraryTeamId) => set({ libraryTeamId }),
  toggleLibraryDiscipline: (discipline) =>
    set(({ libraryDisciplines }) => {
      const next = new Set(libraryDisciplines);
      if (next.has(discipline)) next.delete(discipline);
      else next.add(discipline);
      return { libraryDisciplines: next };
    }),
  clearLibraryFilters: () =>
    set({ libraryQuery: "", libraryTeamId: undefined, libraryDisciplines: new Set() }),
}));
