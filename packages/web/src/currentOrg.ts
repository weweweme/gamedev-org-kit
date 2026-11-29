import type { Org } from "@gamedev-org-kit/schema";
import { orgs } from "./data";
import { useDocs } from "./docStore";
import { useView } from "./store";

export interface CurrentOrg {
  org: Org | undefined;
  /** True for a user-owned chart that can be edited. */
  editable: boolean;
}

/** The org chart selected in the toolbar: a user doc if one has that id, else a template. */
export function useCurrentOrg(): CurrentOrg {
  const orgId = useView((s) => s.orgId);
  const doc = useDocs((s) => s.docs[orgId]);
  if (doc) return { org: doc, editable: true };
  return { org: orgs.find((o) => o.id === orgId), editable: false };
}

/** True when the toolbar is in edit mode on an editable chart. */
export function useEditing(): boolean {
  const mode = useView((s) => s.mode);
  const { editable } = useCurrentOrg();
  return mode === "edit" && editable;
}
