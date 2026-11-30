import type { Org, OrgNode, Process, Role } from "@gamedev-org-kit/schema";
import { customRoleToRole } from "./custom-roles";

/**
 * Cross-file checks that JSON Schema cannot express:
 * every referenced id must exist, ids must be unique, and team membership must not loop.
 */

export interface DataSet {
  roles: Role[];
  orgs: Org[];
  processes: Process[];
}

export interface ReferenceIssue {
  /** Where the problem is, e.g. "role:prop-modeler" or "org:standard/nodes/ad". */
  at: string;
  message: string;
}

export function checkReferences({ roles, orgs, processes }: DataSet): ReferenceIssue[] {
  const issues: ReferenceIssue[] = [];
  const report = (at: string, message: string) => issues.push({ at, message });

  const roleById = new Map<string, Role>();
  for (const role of roles) {
    if (roleById.has(role.id)) report(`role:${role.id}`, "duplicate role id");
    roleById.set(role.id, role);
  }
  const roleExists = (id: string) => roleById.has(id);

  for (const role of roles) {
    const at = `role:${role.id}`;

    if (role.memberOf !== undefined) {
      const parent = roleById.get(role.memberOf);
      if (!parent) report(at, `memberOf "${role.memberOf}" does not exist`);
      else if (!parent.isGroup) report(at, `memberOf "${role.memberOf}" is not a team (isGroup)`);
    }

    for (const { role: other } of role.collaborates ?? []) {
      if (other === role.id) report(at, "collaborates with itself");
      else if (!roleExists(other)) report(at, `collaborates.role "${other}" does not exist`);
    }

    for (const target of role.careerPaths ?? []) {
      if (target === role.id) report(at, "careerPaths includes itself");
      else if (!roleExists(target)) report(at, `careerPaths "${target}" does not exist`);
    }
  }

  for (const role of roles) {
    const seen = new Set<string>([role.id]);
    let current = role.memberOf;
    while (current !== undefined) {
      if (seen.has(current)) {
        report(`role:${role.id}`, `memberOf forms a cycle via "${current}"`);
        break;
      }
      seen.add(current);
      current = roleById.get(current)?.memberOf;
    }
  }

  for (const org of orgs) {
    // The chart's custom roles extend the library for this chart only.
    const orgRoles = new Map(roleById);
    for (const custom of org.customRoles ?? []) {
      const at = `org:${org.id}/customRoles/${custom.id}`;
      if (roleById.has(custom.id))
        report(at, `custom role id "${custom.id}" clashes with a library role`);
      else if (orgRoles.has(custom.id)) report(at, `duplicate custom role id "${custom.id}"`);
      else orgRoles.set(custom.id, customRoleToRole(custom));
    }
    for (const custom of org.customRoles ?? []) {
      if (custom.memberOf === undefined || roleById.has(custom.id)) continue;
      const at = `org:${org.id}/customRoles/${custom.id}`;
      const parent = orgRoles.get(custom.memberOf);
      if (!parent) report(at, `memberOf "${custom.memberOf}" does not exist`);
      else if (!parent.isGroup) report(at, `memberOf "${custom.memberOf}" is not a team (isGroup)`);
      const seen = new Set<string>([custom.id]);
      let current: string | undefined = custom.memberOf;
      while (current !== undefined) {
        if (seen.has(current)) {
          report(at, `memberOf forms a cycle via "${current}"`);
          break;
        }
        seen.add(current);
        current = orgRoles.get(current)?.memberOf;
      }
    }

    const nodeIds = new Set<string>();
    const visit = (node: OrgNode, path: string) => {
      const at = `org:${org.id}/${path}`;
      if (nodeIds.has(node.id)) report(at, `duplicate node id "${node.id}"`);
      nodeIds.add(node.id);
      if (!orgRoles.has(node.role)) report(at, `role "${node.role}" does not exist`);
      for (const covered of node.alsoCovers ?? []) {
        if (!orgRoles.has(covered)) report(at, `alsoCovers role "${covered}" does not exist`);
        else if (covered === node.role)
          report(at, `alsoCovers repeats the node's own role "${covered}"`);
      }
      for (const child of node.children ?? []) visit(child, `${path}/${child.id}`);
    };
    for (const node of org.nodes) visit(node, node.id);

    for (const variant of org.variants ?? []) {
      const at = `org:${org.id}/variants/${variant.id}`;
      for (const [nodeId, parentId] of Object.entries(variant.parentOverrides)) {
        if (!nodeIds.has(nodeId)) report(at, `node "${nodeId}" does not exist`);
        if (parentId === null) continue;
        if (parentId === nodeId) report(at, `node "${nodeId}" cannot be its own parent`);
        else if (!nodeIds.has(parentId)) report(at, `parent "${parentId}" does not exist`);
      }
    }
  }

  for (const process of processes) {
    const phaseIds = new Set<string>();
    for (const phase of process.phases) {
      const at = `process:${process.id}/phases/${phase.id}`;
      if (phaseIds.has(phase.id)) report(at, `duplicate phase id "${phase.id}"`);
      phaseIds.add(phase.id);
      for (const { role } of phase.roles ?? []) {
        if (!roleExists(role)) report(at, `role "${role}" does not exist`);
      }
      for (const role of phase.gate?.decidedBy ?? []) {
        if (!roleExists(role)) report(at, `gate.decidedBy "${role}" does not exist`);
      }
    }
  }

  return issues;
}
