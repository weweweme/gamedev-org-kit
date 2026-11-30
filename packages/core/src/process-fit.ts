import type { Org, OrgNode, PhaseRole, Process, Role } from "@gamedev-org-kit/schema";

/**
 * How well an org chart can staff a process model, phase by phase.
 *
 * - covered: the chart has a node with the required role
 * - shared:  no such node, but someone in the same team (role.memberOf) could cover it,
 *            e.g. a systems designer on a small team also doing combat design
 * - missing: nobody in the chart has the role or works in its team
 */

export type Coverage = "covered" | "shared" | "missing";

export interface NodeRef {
  nodeId: string;
  roleId: string;
  /** The node's label, if the chart overrides the role name. */
  label: OrgNode["label"];
  optional: boolean;
  /** People on this node, as written in the chart (undefined when not set). */
  headcount: number | undefined;
  /** True when this node holds the role through alsoCovers (as an extra hat). */
  extraHat?: boolean;
}

export interface RoleFit {
  roleId: string;
  involvement: PhaseRole["involvement"];
  status: Coverage;
  /** Nodes that have exactly this role. */
  holders: NodeRef[];
  /** For "shared": nodes in the same team that could cover it. */
  teammates: NodeRef[];
  /** For "covered": every holder is marked optional in the chart. */
  optionalOnly: boolean;
}

export interface PhaseFit {
  phaseId: string;
  roles: RoleFit[];
  counts: Record<Coverage, number> & { total: number };
}

export interface ProcessFit {
  phases: PhaseFit[];
  /** Roles missing in at least one phase, in first-seen order. */
  missingRoles: string[];
  /** Roles only covered by teammates in at least one phase (and never missing). */
  sharedRoles: string[];
}

function collectNodes(org: Org, coversOf: Map<string, string[]>): NodeRef[] {
  const refs: NodeRef[] = [];
  const walk = (nodes: OrgNode[]) => {
    for (const node of nodes) {
      if (node.alsoCovers?.length) coversOf.set(node.id, node.alsoCovers);
      refs.push({
        nodeId: node.id,
        roleId: node.role,
        label: node.label,
        optional: node.optional ?? false,
        headcount: node.headcount,
      });
      walk(node.children ?? []);
    }
  };
  walk(org.nodes);
  return refs;
}

export function fitProcessToOrg(
  process: Process,
  org: Org,
  rolesById: ReadonlyMap<string, Role>,
): ProcessFit {
  const coversOf = new Map<string, string[]>();
  const nodes = collectNodes(org, coversOf);

  // A node holds its own role and every role in alsoCovers (as an extra hat).
  const byRole = new Map<string, NodeRef[]>();
  const hold = (roleId: string, ref: NodeRef) =>
    byRole.set(roleId, [...(byRole.get(roleId) ?? []), ref]);
  for (const ref of nodes) {
    hold(ref.roleId, ref);
    for (const covered of coversOf.get(ref.nodeId) ?? []) hold(covered, { ...ref, extraHat: true });
  }

  // Nodes per team: a node belongs to the team of each role it holds (memberOf), and a team node
  // to itself. A node joins each team once, even when several of its hats fall in that team.
  const byTeam = new Map<string, NodeRef[]>();
  const addToTeam = (team: string, ref: NodeRef) => {
    const members = byTeam.get(team) ?? [];
    if (!members.some((m) => m.nodeId === ref.nodeId)) byTeam.set(team, [...members, ref]);
  };
  for (const ref of nodes) {
    const role = rolesById.get(ref.roleId);
    if (role?.memberOf) addToTeam(role.memberOf, ref);
    if (role?.isGroup) addToTeam(role.id, ref);
    for (const covered of coversOf.get(ref.nodeId) ?? []) {
      const team = rolesById.get(covered)?.memberOf;
      if (team) addToTeam(team, { ...ref, extraHat: true });
    }
  }

  const fitRole = ({ role: roleId, involvement }: PhaseRole): RoleFit => {
    const holders = byRole.get(roleId) ?? [];
    if (holders.length > 0) {
      return {
        roleId,
        involvement,
        status: "covered",
        holders,
        teammates: [],
        optionalOnly: holders.every((h) => h.optional),
      };
    }
    const team = rolesById.get(roleId)?.memberOf;
    const teammates = team ? (byTeam.get(team) ?? []) : [];
    return {
      roleId,
      involvement,
      status: teammates.length > 0 ? "shared" : "missing",
      holders: [],
      teammates,
      optionalOnly: false,
    };
  };

  const phases: PhaseFit[] = process.phases.map((phase) => {
    const roles = (phase.roles ?? []).map(fitRole);
    const counts = { total: roles.length, covered: 0, shared: 0, missing: 0 };
    for (const fit of roles) counts[fit.status]++;
    return { phaseId: phase.id, roles, counts };
  });

  const missing = new Set<string>();
  const shared = new Set<string>();
  for (const phase of phases) {
    for (const fit of phase.roles) {
      if (fit.status === "missing") missing.add(fit.roleId);
      if (fit.status === "shared") shared.add(fit.roleId);
    }
  }

  return {
    phases,
    missingRoles: [...missing],
    sharedRoles: [...shared].filter((id) => !missing.has(id)),
  };
}

export type Involvement = PhaseRole["involvement"];

export interface PhaseHeadcount {
  phaseId: string;
  /** People on required (non-optional) nodes that hold a role the phase needs. */
  total: number;
  /** People on optional nodes (contractors, later hires) that hold a needed role. */
  optional: number;
  /** Required people only, by the role's involvement. */
  byInvolvement: Record<Involvement, number>;
  /** Required people only, by discipline of the required role. */
  byDiscipline: Partial<Record<Role["discipline"], number>>;
  /** Holder nodes without a headcount, counted as one person each. */
  estimatedNodes: number;
}

/**
 * How many people each phase pulls in, from a process fit.
 * Only holders of covered roles count: shared roles reuse people already on the team,
 * and gaps have nobody. A holder without a headcount counts as one person.
 * Optional nodes (contractors, positions filled later) are counted apart from the core team.
 */
export function phaseHeadcounts(
  fit: ProcessFit,
  rolesById: ReadonlyMap<string, Role>,
): PhaseHeadcount[] {
  return fit.phases.map((phase) => {
    const result: PhaseHeadcount = {
      phaseId: phase.phaseId,
      total: 0,
      optional: 0,
      byInvolvement: { lead: 0, core: 0, support: 0 },
      byDiscipline: {},
      estimatedNodes: 0,
    };
    const seen = new Set<string>();
    for (const roleFit of phase.roles) {
      if (roleFit.status !== "covered") continue;
      const discipline = rolesById.get(roleFit.roleId)?.discipline;
      for (const holder of roleFit.holders) {
        if (seen.has(holder.nodeId)) continue;
        seen.add(holder.nodeId);
        const people = holder.headcount ?? 1;
        if (holder.headcount === undefined) result.estimatedNodes++;
        if (holder.optional) {
          result.optional += people;
          continue;
        }
        result.total += people;
        result.byInvolvement[roleFit.involvement] += people;
        if (discipline) {
          result.byDiscipline[discipline] = (result.byDiscipline[discipline] ?? 0) + people;
        }
      }
    }
    return result;
  });
}
