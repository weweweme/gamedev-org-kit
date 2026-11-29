import { buildOrgView, type OrgView } from "@gamedev-org-kit/core";
import { useMemo } from "react";
import { useCurrentOrg } from "./currentOrg";
import { useRoles } from "./roles";
import { ancestorsOf, nodeMatches } from "./search";
import { useView } from "./store";

const empty: OrgView = { nodes: [], edges: [], flows: [] };

export interface OrgViews {
  /** Current detail level and variant, ignoring collapse. */
  full: OrgView;
  /** What is drawn: collapse applied, with ancestors of search matches expanded. */
  view: OrgView;
  /** Node ids matching the search at the current detail level. */
  matchIds: string[];
  /** Matches that exist only in the detailed view (when currently simple). */
  detailedOnlyMatchCount: number;
}

export function useOrgViews(): OrgViews {
  const { detail, variantId, collapsed, query } = useView();
  const { org } = useCurrentOrg();
  const rolesById = useRoles();

  return useMemo(() => {
    if (!org) return { full: empty, view: empty, matchIds: [], detailedOnlyMatchCount: 0 };

    const full = buildOrgView(org, rolesById, { detail, variantId });
    const matchIds = full.nodes
      .filter((node) => nodeMatches(node, query, rolesById))
      .map((node) => node.id);

    let detailedOnlyMatchCount = 0;
    if (query && detail === "simple") {
      const detailed = buildOrgView(org, rolesById, { detail: "detailed", variantId });
      detailedOnlyMatchCount =
        detailed.nodes.filter((node) => nodeMatches(node, query, rolesById)).length -
        matchIds.length;
    }

    const expanded = ancestorsOf(full, matchIds);
    const effectiveCollapsed = new Set([...collapsed].filter((id) => !expanded.has(id)));
    const view = buildOrgView(org, rolesById, { detail, variantId, collapsed: effectiveCollapsed });

    return { full, view, matchIds, detailedOnlyMatchCount };
  }, [org, rolesById, detail, variantId, collapsed, query]);
}
