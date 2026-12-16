/**
 * TypeScript types mirroring schemas/*.schema.json (v1).
 * Keep in sync with the JSON Schemas; the schemas are the source of truth.
 */
import type { SchemaVersion } from "./version";

export type LocalizedText = Record<string, string>;

export interface Source {
  title: string;
  url?: string;
  note?: string;
}

export type Discipline =
  | "leadership"
  | "design"
  | "programming"
  | "art"
  | "tech-art"
  | "audio"
  | "production"
  | "qa"
  | "live-ops"
  | "business"
  | "corporate";

export interface Collaboration {
  role: string;
  gives?: LocalizedText;
  receives?: LocalizedText;
}

export interface Role {
  schemaVersion: SchemaVersion;
  id: string;
  name: LocalizedText;
  aliases?: string[];
  discipline: Discipline;
  isGroup?: boolean;
  memberOf?: string;
  summary: LocalizedText;
  responsibilities?: LocalizedText[];
  collaborates?: Collaboration[];
  careerPaths?: string[];
  sources?: Source[];
}

export type OrgScale = "solo" | "indie" | "small" | "mid" | "large";

/** Someone actually in a position on the user's team. */
export interface Person {
  name: string;
  title?: string;
}

export interface OrgNode {
  id: string;
  role: string;
  label?: LocalizedText;
  level: "simple" | "detailed";
  optional?: boolean;
  headcount?: number;
  /** Other roles this position also covers (several hats). */
  alsoCovers?: string[];
  people?: Person[];
  notes?: LocalizedText;
  children?: OrgNode[];
}

export interface OrgVariant {
  id: string;
  name: LocalizedText;
  description?: LocalizedText;
  parentOverrides: Record<string, string | null>;
}

/** A role defined inside one org chart (not in the role library). */
export interface CustomRole {
  id: string;
  name: LocalizedText;
  discipline: Discipline;
  isGroup?: boolean;
  memberOf?: string;
  summary?: LocalizedText;
}

export interface Org {
  schemaVersion: SchemaVersion;
  id: string;
  name: LocalizedText;
  description?: LocalizedText;
  genre?: LocalizedText;
  scale?: OrgScale;
  nodes: OrgNode[];
  customRoles?: CustomRole[];
  variants?: OrgVariant[];
  sources?: Source[];
}

export interface PhaseRole {
  role: string;
  involvement: "lead" | "core" | "support";
}

export interface Phase {
  id: string;
  name: LocalizedText;
  goal: LocalizedText;
  repeats?: boolean;
  typicalDuration?: LocalizedText;
  roles?: PhaseRole[];
  deliverables?: LocalizedText[];
  gate?: { criteria: LocalizedText[]; decidedBy?: string[] };
}

export interface Process {
  schemaVersion: SchemaVersion;
  id: string;
  name: LocalizedText;
  summary: LocalizedText;
  style: "sequential" | "iterative" | "flow" | "hybrid";
  /** Phases run at the same time (kanban states, overlapping update cycles). */
  concurrent?: boolean;
  bestFor?: LocalizedText[];
  tradeoffs?: LocalizedText[];
  phases: Phase[];
  sources?: Source[];
}

/**
 * How long one phase runs: whole months, weeks, or a number of fixed-length cycles
 * (sprints, milestones, updates). Exactly one form is set.
 */
export interface PlanPhaseEntry {
  phase: string;
  months?: number;
  weeks?: number;
  cycles?: number;
  cycleWeeks?: number;
}

/** A month as "YYYY-MM". */
export type PlanMonth = string;

export interface Plan {
  schemaVersion: SchemaVersion;
  id: string;
  name: LocalizedText;
  /** Org chart id (template or own chart). */
  org: string;
  /** Process model id. */
  process: string;
  /** ISO 4217 code; KRW when absent. */
  currency?: string;
  start: PlanMonth;
  phases: PlanPhaseEntry[];
  roleRates?: { role: string; monthly: number }[];
  nodeRates?: { node: string; monthly: number }[];
  contracts?: { node: string; phase: string; amount: number; note?: string }[];
  fixedCosts?: { name: string; monthly: number }[];
  funding?: { name: string; amount: number; month: PlanMonth }[];
  notes?: string;
  /** What actually happened, to compare with the plan. */
  progress?: PlanProgress;
}

/** "YYYY-MM-DD" */
export type PlanDate = string;

export interface PlanProgress {
  /** The day each finished phase really ended. */
  phases?: { phase: string; done: PlanDate }[];
  /** Money really spent in a month. */
  spending?: { month: PlanMonth; amount: number }[];
  /** Work items of a phase, with who owns them and how far along they are. */
  tasks?: PlanWorkItem[];
}

export type WorkStatus = "todo" | "doing" | "done";

export interface PlanWorkItem {
  id: string;
  /** Process phase id. */
  phase: string;
  title: string;
  /** Org chart node that owns the item. */
  owner?: string;
  status: WorkStatus;
  /** "YYYY-MM-DD": when the item should be done, if it has its own deadline. */
  due?: string;
}

export type DocumentKind = "role" | "org" | "process" | "plan";
