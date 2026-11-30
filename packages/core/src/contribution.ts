import type { CustomRole, Org, OrgNode, Role } from "@gamedev-org-kit/schema";
import { stripPeople } from "./share";

/**
 * Turns a user's chart into files ready for a pull request to data/: the chart for
 * data/orgs/ and each custom role as a library role for data/roles/.
 */

export type ContributionWarning =
  | { kind: "peopleRemoved"; count: number }
  | { kind: "roleRenamed"; from: string; to: string }
  | { kind: "roleNeedsId"; id: string }
  | { kind: "roleNeedsSummary"; id: string }
  | { kind: "noSources" };

export interface Contribution {
  org: Org;
  roles: Role[];
  warnings: ContributionWarning[];
}

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** "Toon Shading Artist" → "toon-shading-artist"; undefined when nothing usable is left. */
export function slugify(text: string | undefined): string | undefined {
  const slug = (text ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return ID_PATTERN.test(slug) ? slug : undefined;
}

const countPeople = (nodes: OrgNode[]): number =>
  nodes.reduce(
    (sum, node) => sum + (node.people?.length ?? 0) + countPeople(node.children ?? []),
    0,
  );

export function prepareContribution(
  org: Org,
  libraryRoles: ReadonlyMap<string, Role>,
): Contribution {
  const warnings: ContributionWarning[] = [];

  const people = countPeople(org.nodes);
  let next: Org = people > 0 ? stripPeople(org) : structuredClone(org);
  if (people > 0) warnings.push({ kind: "peopleRemoved", count: people });

  // Auto ids like custom-1 mean nothing in the library: rename from the English name if possible.
  const taken = new Set(libraryRoles.keys());
  const renames = new Map<string, string>();
  const customRoles = next.customRoles ?? [];
  for (const custom of customRoles) {
    if (!/^custom-\d+$/.test(custom.id)) {
      taken.add(custom.id);
      continue;
    }
    const slug = slugify(custom.name.en);
    if (slug && !taken.has(slug)) {
      renames.set(custom.id, slug);
      taken.add(slug);
      warnings.push({ kind: "roleRenamed", from: custom.id, to: slug });
    } else {
      taken.add(custom.id);
      warnings.push({ kind: "roleNeedsId", id: custom.id });
    }
  }
  const rename = (id: string) => renames.get(id) ?? id;

  const roles: Role[] = customRoles.map((custom: CustomRole) => {
    const id = rename(custom.id);
    if (!custom.summary) warnings.push({ kind: "roleNeedsSummary", id });
    return {
      schemaVersion: 1,
      id,
      name: custom.name,
      discipline: custom.discipline,
      ...(custom.isGroup ? { isGroup: true } : {}),
      ...(custom.memberOf ? { memberOf: rename(custom.memberOf) } : {}),
      // A library role needs a summary; the name stands in until the contributor writes one.
      summary: custom.summary ?? { ...custom.name },
    };
  });

  const renameNodes = (nodes: OrgNode[]): OrgNode[] =>
    nodes.map((node) => ({
      ...node,
      role: rename(node.role),
      ...(node.alsoCovers ? { alsoCovers: node.alsoCovers.map(rename) } : {}),
      ...(node.children ? { children: renameNodes(node.children) } : {}),
    }));
  const { customRoles: _custom, ...rest } = next;
  next = { ...rest, nodes: renameNodes(next.nodes) };

  if (!next.sources?.length) warnings.push({ kind: "noSources" });
  return { org: next, roles, warnings };
}
