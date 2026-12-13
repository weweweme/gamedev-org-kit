import { pickText, rolesForOrg } from "@gamedev-org-kit/core";
import type { Org, OrgNode, Plan, Process, Role } from "@gamedev-org-kit/schema";
import { useMemo } from "react";
import { orgs, processes, rolesById } from "../../data";
import { useDocs } from "../../docStore";
import type { Lang } from "../../i18n";
import { useProcessDocs } from "../../processDocStore";

/** The org chart and process a plan points at: own documents first, then templates. */
export function usePlanSources(plan: Plan | undefined): {
  org: Org | undefined;
  process: Process | undefined;
  roles: ReadonlyMap<string, Role>;
} {
  const orgDoc = useDocs((s) => (plan ? s.docs[plan.org] : undefined));
  const processDoc = useProcessDocs((s) => (plan ? s.docs[plan.process] : undefined));
  const org = orgDoc ?? orgs.find((o) => o.id === plan?.org);
  const process = processDoc ?? processes.find((p) => p.id === plan?.process);
  const roles = useMemo(() => rolesForOrg(org, rolesById), [org]);
  return { org, process, roles };
}

/** Name of a node as the chart shows it: its label, else its role's name. */
export function nodeName(
  node: Pick<OrgNode, "label" | "role"> | undefined,
  roles: ReadonlyMap<string, Role>,
  lang: Lang,
): string {
  if (!node) return "";
  return pickText(node.label, lang) || pickText(roles.get(node.role)?.name, lang) || node.role;
}
