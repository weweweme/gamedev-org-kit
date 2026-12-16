import type {
  LocalizedText,
  Org,
  OrgNode,
  Plan,
  Process,
  WorkStatus,
} from "@gamedev-org-kit/schema";
import type { PlanResult } from "./plan";

/**
 * Turns a plan into dated work items for task tools and calendars: each phase, each sprint of a
 * phase planned as cycles, deliverables and gates at the phase's end, hires before people start,
 * contracted work, and the work items recorded under progress (due on their own date, or at
 * their phase's end). Text comes from the caller in the UI language.
 */

export type TaskKind = "phase" | "sprint" | "deliverable" | "work" | "gate" | "hire" | "contract";

export interface PlanTask {
  kind: TaskKind;
  title: string;
  /** "YYYY-MM-DD", inclusive. A deadline has start = end. */
  start: string;
  end: string;
  /** Phase the item belongs to (its name), if any. */
  phase: string | undefined;
  /** Role names involved. */
  roles: string[];
  notes: string;
  /** Work items: who owns it (the org node's name) and how far along it is. */
  owner?: string;
  status?: WorkStatus;
}

export interface TaskLabels {
  phase: (id: string) => string;
  node: (id: string) => string;
  role: (id: string) => string;
  /** A localized text in the UI language. */
  pick: (text: LocalizedText) => string;
  text: (key: string, values?: Record<string, string | number>) => string;
  money: (amount: number) => string;
}

const DAY = 86_400_000;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).getTime();
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function planTasks(
  plan: Plan,
  result: PlanResult,
  org: Org,
  process: Process,
  labels: TaskLabels,
): PlanTask[] {
  const tasks: PlanTask[] = [];
  const phaseOf = new Map(process.phases.map((p) => [p.id, p]));
  const nodes = new Map<string, OrgNode>();
  const walk = (list: OrgNode[]) => {
    for (const node of list) {
      nodes.set(node.id, node);
      walk(node.children ?? []);
    }
  };
  walk(org.nodes);

  for (const info of result.phases) {
    if (!info.days || !info.endDate) continue;
    const phase = phaseOf.get(info.phaseId);
    const name = labels.phase(info.phaseId);
    const roles = (phase?.roles ?? [])
      .filter((r) => r.involvement !== "support")
      .map((r) => labels.role(r.role));
    tasks.push({
      kind: "phase",
      title: name,
      start: info.startDate,
      end: info.endDate,
      phase: name,
      roles,
      notes: phase ? labels.pick(phase.goal) : "",
    });
    if (info.cycles) {
      const length = info.cycles.weeks * 7 * DAY;
      for (let i = 0; i < info.cycles.count; i++) {
        const from = day(info.startDate) + i * length;
        tasks.push({
          kind: "sprint",
          title: labels.text("sprint", { phase: name, n: i + 1, count: info.cycles.count }),
          start: iso(from),
          end: iso(from + length - DAY),
          phase: name,
          roles,
          notes: "",
        });
      }
    }
    for (const deliverable of phase?.deliverables ?? []) {
      tasks.push({
        kind: "deliverable",
        title: labels.text("deliverable", { name: labels.pick(deliverable) }),
        start: info.endDate,
        end: info.endDate,
        phase: name,
        roles,
        notes: "",
      });
    }
    if (phase?.gate) {
      tasks.push({
        kind: "gate",
        title: labels.text("gate", { phase: name }),
        start: info.endDate,
        end: info.endDate,
        phase: name,
        roles: (phase.gate.decidedBy ?? []).map(labels.role),
        notes: phase.gate.criteria.map((c) => `- ${labels.pick(c)}`).join("\n"),
      });
    }
  }

  // Work items, due on their own date or at their phase's end.
  for (const item of plan.progress?.tasks ?? []) {
    const info = result.phases.find((p) => p.phaseId === item.phase);
    const due = item.due ?? info?.endDate;
    if (!due) continue;
    const node = item.owner ? nodes.get(item.owner) : undefined;
    tasks.push({
      kind: "work",
      title: item.title,
      start: due,
      end: due,
      phase: labels.phase(item.phase),
      roles: node ? [labels.role(node.role)] : [],
      notes: "",
      ...(item.owner ? { owner: labels.node(item.owner) } : {}),
      status: item.status,
    });
  }

  // Hiring: everyone on staff who starts after the first month, due the day they start.
  for (const staff of result.staff) {
    if (staff.optional || !staff.joins || staff.joins === result.start) continue;
    const start = `${staff.joins}-01`;
    tasks.push({
      kind: "hire",
      title: labels.text("hire", { name: labels.node(staff.nodeId), count: staff.people }),
      start,
      end: start,
      phase: undefined,
      roles: [labels.role(staff.roleId)],
      notes: "",
    });
  }

  // Contracted work, over its phase.
  for (const contract of plan.contracts ?? []) {
    const info = result.phases.find((p) => p.phaseId === contract.phase);
    if (!info?.days || !info.endDate) continue;
    const node = nodes.get(contract.node);
    tasks.push({
      kind: "contract",
      title: labels.text("contract", { name: labels.node(contract.node) }),
      start: info.startDate,
      end: info.endDate,
      phase: labels.phase(contract.phase),
      roles: node ? [labels.role(node.role)] : [],
      notes: [labels.money(contract.amount), contract.note ?? ""].filter(Boolean).join(" · "),
    });
  }

  const order: TaskKind[] = ["phase", "sprint", "contract", "deliverable", "work", "gate", "hire"];
  return tasks.sort(
    (a, b) => a.start.localeCompare(b.start) || order.indexOf(a.kind) - order.indexOf(b.kind),
  );
}

const csvCell = (value: string) =>
  /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
const csv = (rows: string[][]) => rows.map((row) => row.map(csvCell).join(",")).join("\n");

/** Notion: import as a database; Start and End become date properties. */
export function tasksToNotionCsv(tasks: PlanTask[], head: Record<string, string>): string {
  return csv([
    [
      head.name ?? "Name",
      head.type ?? "Type",
      head.start ?? "Start",
      head.end ?? "End",
      head.phase ?? "Phase",
      head.roles ?? "Roles",
      head.owner ?? "Owner",
      head.status ?? "Status",
      head.notes ?? "Notes",
    ],
    ...tasks.map((t) => [
      t.title,
      head[`kind.${t.kind}`] ?? t.kind,
      t.start,
      t.end,
      t.phase ?? "",
      t.roles.join(", "),
      t.owner ?? "",
      t.status ? (head[`status.${t.status}`] ?? t.status) : "",
      t.notes,
    ]),
  ]);
}

const JIRA_TYPE: Record<TaskKind, string> = {
  phase: "Epic",
  sprint: "Task",
  deliverable: "Story",
  work: "Task",
  gate: "Task",
  hire: "Task",
  contract: "Task",
};

const JIRA_STATUS: Record<WorkStatus, string> = {
  todo: "To Do",
  doing: "In Progress",
  done: "Done",
};

/** Jira: map the columns in Jira's CSV importer (English headers it recognizes). */
export function tasksToJiraCsv(tasks: PlanTask[]): string {
  const label = (value: string) => value.trim().replace(/\s+/g, "-");
  return csv([
    ["Summary", "Issue Type", "Description", "Start date", "Due date", "Labels", "Status"],
    ...tasks.map((t) => [
      t.title,
      JIRA_TYPE[t.kind],
      [
        t.notes,
        t.owner ? `Owner: ${t.owner}` : "",
        t.roles.length ? `Roles: ${t.roles.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      t.start,
      t.end,
      [t.kind, t.phase ? label(t.phase) : ""].filter(Boolean).join(" "),
      t.status ? JIRA_STATUS[t.status] : "",
    ]),
  ]);
}

const icsText = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");

/** Folds a content line at 75 octets, as iCalendar requires. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const width = new TextEncoder().encode(char).length;
    if (size + width > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += width;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/** Calendar (.ics) with all-day events; deliverables are left out to keep it readable. */
export function tasksToIcs(
  tasks: PlanTask[],
  { calendar, uidBase, stamp }: { calendar: string; uidBase: string; stamp: string },
): string {
  const compact = (d: string) => d.replace(/-/g, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//gamedev-org-kit//plan//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${icsText(calendar)}`,
  ];
  tasks
    .filter((t) => t.kind !== "deliverable")
    .forEach((t, i) => {
      lines.push(
        "BEGIN:VEVENT",
        `UID:${uidBase}-${i}@gamedev-org-kit`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${compact(t.start)}`,
        `DTEND;VALUE=DATE:${compact(iso(day(t.end) + DAY))}`,
        `SUMMARY:${icsText(t.title)}`,
        ...(t.notes || t.roles.length || t.owner
          ? [
              `DESCRIPTION:${icsText([t.notes, t.owner ?? "", t.roles.join(", ")].filter(Boolean).join("\n"))}`,
            ]
          : []),
        `CATEGORIES:${t.kind.toUpperCase()}`,
        "END:VEVENT",
      );
    });
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
