import type { LocalizedText, Phase, PhaseRole, Process } from "@gamedev-org-kit/schema";

/**
 * Pure editing operations on a process model, like edit.ts for org charts.
 * Every function returns a new Process and never mutates its input.
 */

const clone = (process: Process): Process => structuredClone(process);

function locate(process: Process, phaseId: string): { phase: Phase; index: number } {
  const index = process.phases.findIndex((p) => p.id === phaseId);
  const phase = process.phases[index];
  if (!phase) throw new Error(`Phase "${phaseId}" not found`);
  return { phase, index };
}

/** A copy with a new id and name, e.g. to start editing from a template. */
export function copyProcess(process: Process, id: string, name: LocalizedText): Process {
  const { sources: _sources, ...rest } = clone(process);
  return { ...rest, id, name };
}

/** A phase id derived from `base` that the process does not use yet. */
export function uniquePhaseId(process: Process, base: string): string {
  const used = new Set(process.phases.map((p) => p.id));
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

export type ProcessPatch = Partial<Pick<Process, "name" | "summary" | "style" | "concurrent">>;

export function updateProcess(process: Process, patch: ProcessPatch): Process {
  return { ...process, ...patch };
}

/** Adds a phase after `afterPhaseId` (or at the end when null). */
export function addPhase(
  process: Process,
  afterPhaseId: string | null,
  phase: Pick<Phase, "name" | "goal">,
): { process: Process; phaseId: string } {
  const next = clone(process);
  const id = uniquePhaseId(next, "phase");
  const at = afterPhaseId === null ? next.phases.length : locate(next, afterPhaseId).index + 1;
  next.phases.splice(at, 0, { id, ...phase });
  return { process: next, phaseId: id };
}

export function removePhase(process: Process, phaseId: string): Process {
  if (process.phases.length <= 1) throw new Error("A process needs at least one phase");
  locate(process, phaseId);
  return { ...process, phases: process.phases.filter((p) => p.id !== phaseId) };
}

export function movePhase(process: Process, phaseId: string, delta: -1 | 1): Process {
  const { index } = locate(process, phaseId);
  const target = index + delta;
  if (target < 0 || target >= process.phases.length) return process;
  const phases = [...process.phases];
  const [phase] = phases.splice(index, 1);
  phases.splice(target, 0, phase as Phase);
  return { ...process, phases };
}

export interface PhasePatch {
  name?: LocalizedText;
  goal?: LocalizedText;
  repeats?: boolean;
  typicalDuration?: LocalizedText | null;
  deliverables?: LocalizedText[] | null;
  /** Gate criteria; an empty list removes the gate. */
  gateCriteria?: LocalizedText[];
  gateDecidedBy?: string[];
}

const isEmptyText = (text: LocalizedText | null | undefined) =>
  !text || Object.values(text).every((value) => value.trim() === "");

/** Updates phase fields; null or empty values remove optional fields. */
export function updatePhase(process: Process, phaseId: string, patch: PhasePatch): Process {
  const next = clone(process);
  const { phase } = locate(next, phaseId);

  if (patch.name !== undefined) phase.name = patch.name;
  if (patch.goal !== undefined) phase.goal = patch.goal;
  if (patch.repeats !== undefined) {
    if (patch.repeats) phase.repeats = true;
    else delete phase.repeats;
  }
  if (patch.typicalDuration !== undefined) {
    if (isEmptyText(patch.typicalDuration)) delete phase.typicalDuration;
    else phase.typicalDuration = patch.typicalDuration as LocalizedText;
  }
  if (patch.deliverables !== undefined) {
    const items = (patch.deliverables ?? []).filter((item) => !isEmptyText(item));
    if (items.length) phase.deliverables = items;
    else delete phase.deliverables;
  }
  if (patch.gateCriteria !== undefined || patch.gateDecidedBy !== undefined) {
    const criteria = (patch.gateCriteria ?? phase.gate?.criteria ?? []).filter(
      (item) => !isEmptyText(item),
    );
    const decidedBy = patch.gateDecidedBy ?? phase.gate?.decidedBy ?? [];
    if (criteria.length === 0) delete phase.gate;
    else phase.gate = decidedBy.length ? { criteria, decidedBy } : { criteria };
  }
  return next;
}

/** Adds, changes, or (with null) removes a role's involvement in a phase. */
export function setPhaseRole(
  process: Process,
  phaseId: string,
  roleId: string,
  involvement: PhaseRole["involvement"] | null,
): Process {
  const next = clone(process);
  const { phase } = locate(next, phaseId);
  const roles = (phase.roles ?? []).filter((r) => r.role !== roleId);
  if (involvement) {
    const existing = phase.roles?.findIndex((r) => r.role === roleId) ?? -1;
    const entry = { role: roleId, involvement };
    if (existing >= 0) roles.splice(existing, 0, entry);
    else roles.push(entry);
  }
  if (roles.length) phase.roles = roles;
  else delete phase.roles;
  // A role that leaves the phase can no longer decide its gate.
  if (!involvement && phase.gate?.decidedBy?.includes(roleId)) {
    const decidedBy = phase.gate.decidedBy.filter((id) => id !== roleId);
    phase.gate = decidedBy.length
      ? { ...phase.gate, decidedBy }
      : { criteria: phase.gate.criteria };
  }
  return next;
}

const INVOLVEMENT_RANK: Record<PhaseRole["involvement"], number> = { support: 0, core: 1, lead: 2 };

/**
 * Brings phases from another process model into this one, to mix methods (for example stage-gate
 * planning, scrum sprints in production, kanban after launch). The phases go after `after`, or
 * at the end; clashing ids get a suffix.
 *
 * With `merge`, the picked phases become a single phase named after the source model that holds
 * all their roles (at the highest involvement any of them asks). That suits a model whose phases
 * run at the same time, like kanban states. The result is a sequential, "hybrid" process.
 */
export function importPhases(
  process: Process,
  source: Process,
  phaseIds: readonly string[],
  { merge = false, after }: { merge?: boolean; after?: string } = {},
): Process {
  const picked = source.phases.filter((phase) => phaseIds.includes(phase.id));
  if (!picked.length) return process;
  const next = clone(process);
  let incoming: Phase[];
  if (merge) {
    const roles = new Map<string, PhaseRole["involvement"]>();
    for (const phase of picked) {
      for (const { role, involvement } of phase.roles ?? []) {
        const current = roles.get(role);
        if (!current || INVOLVEMENT_RANK[involvement] > INVOLVEMENT_RANK[current])
          roles.set(role, involvement);
      }
    }
    incoming = [
      {
        id: uniquePhaseId(next, source.id),
        name: structuredClone(source.name),
        goal: structuredClone(source.summary),
        ...(picked.some((phase) => phase.repeats) ? { repeats: true } : {}),
        roles: [...roles].map(([role, involvement]) => ({ role, involvement })),
      },
    ];
  } else {
    incoming = [];
    for (const phase of picked) {
      const copy = structuredClone(phase);
      copy.id = uniquePhaseId({ ...next, phases: [...next.phases, ...incoming] }, phase.id);
      incoming.push(copy);
    }
  }
  const at =
    after === undefined ? next.phases.length : next.phases.findIndex((p) => p.id === after) + 1;
  next.phases.splice(at <= 0 ? next.phases.length : at, 0, ...incoming);
  next.style = "hybrid";
  delete next.concurrent;
  return next;
}
