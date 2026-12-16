import type { Org, Plan, Process, Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { computePlan } from "./plan";
import {
  planTasks,
  type TaskLabels,
  tasksToIcs,
  tasksToJiraCsv,
  tasksToNotionCsv,
} from "./plan-tasks";

const role = (id: string): Role => ({
  schemaVersion: 1,
  id,
  name: { ko: id },
  discipline: "design",
  summary: { ko: "" },
});
const rolesById = new Map(["pd", "dev", "art"].map((id) => [id, role(id)]));
const org: Org = {
  schemaVersion: 1,
  id: "o",
  name: { ko: "o" },
  nodes: [
    {
      id: "lead",
      role: "pd",
      level: "simple",
      children: [
        { id: "coder", role: "dev", level: "simple", headcount: 2 },
        { id: "trailer", role: "art", level: "detailed", optional: true },
      ],
    },
  ],
};
const process: Process = {
  schemaVersion: 1,
  id: "q",
  name: { ko: "q" },
  summary: { ko: "" },
  style: "hybrid",
  phases: [
    {
      id: "pre",
      name: { ko: "기획" },
      goal: { ko: "재미 찾기" },
      roles: [{ role: "pd", involvement: "lead" }],
      deliverables: [{ ko: "기획서" }],
      gate: { criteria: [{ ko: "재미 검증" }], decidedBy: ["pd"] },
    },
    {
      id: "sprint",
      name: { ko: "스프린트" },
      goal: { ko: "만들기" },
      repeats: true,
      roles: [
        { role: "pd", involvement: "lead" },
        { role: "dev", involvement: "core" },
        { role: "art", involvement: "support" },
      ],
    },
  ],
};
const plan: Plan = {
  schemaVersion: 1,
  id: "p",
  name: { ko: "p" },
  org: "o",
  process: "q",
  start: "2027-01",
  phases: [
    { phase: "pre", months: 2 },
    { phase: "sprint", cycles: 3, cycleWeeks: 2 },
  ],
  contracts: [{ node: "trailer", phase: "sprint", amount: 500, note: "teaser" }],
};
const labels: TaskLabels = {
  phase: (id) => process.phases.find((p) => p.id === id)?.name.ko ?? id,
  node: (id) => ({ lead: "PD", coder: "프로그래머", trailer: "트레일러" })[id] ?? id,
  role: (id) => id.toUpperCase(),
  pick: (text) => text.ko ?? "",
  text: (key, v = {}) =>
    ({
      sprint: `${v.phase} ${v.n}/${v.count}`,
      deliverable: `산출물: ${v.name}`,
      gate: `게이트: ${v.phase}`,
      hire: `채용: ${v.name} (${v.count}명)`,
      contract: `외주: ${v.name}`,
    })[key] ?? key,
  money: (n) => `${n}원`,
};
const result = computePlan(plan, org, process, rolesById);
const tasks = planTasks(plan, result, org, process, labels);

describe("planTasks", () => {
  it("lists phases, sprints, deliverables, gates, hires, and contracts with dates", () => {
    expect(tasks.map((t) => [t.kind, t.title, t.start, t.end])).toEqual([
      ["phase", "기획", "2027-01-01", "2027-02-28"],
      ["deliverable", "산출물: 기획서", "2027-02-28", "2027-02-28"],
      ["gate", "게이트: 기획", "2027-02-28", "2027-02-28"],
      ["phase", "스프린트", "2027-03-01", "2027-04-11"],
      ["sprint", "스프린트 1/3", "2027-03-01", "2027-03-14"],
      ["contract", "외주: 트레일러", "2027-03-01", "2027-04-11"],
      ["hire", "채용: 프로그래머 (2명)", "2027-03-01", "2027-03-01"],
      ["sprint", "스프린트 2/3", "2027-03-15", "2027-03-28"],
      ["sprint", "스프린트 3/3", "2027-03-29", "2027-04-11"],
    ]);
  });

  it("carries goals, gate criteria, deciders, lead and core roles, and contract amounts", () => {
    const by = (kind: string) => tasks.find((t) => t.kind === kind);
    expect(by("phase")).toMatchObject({ notes: "재미 찾기", roles: ["PD"] });
    expect(by("gate")).toMatchObject({ notes: "- 재미 검증", roles: ["PD"] });
    expect(by("sprint")?.roles).toEqual(["PD", "DEV"]);
    expect(by("contract")).toMatchObject({
      notes: "500원 · teaser",
      roles: ["ART"],
      phase: "스프린트",
    });
  });
});

describe("task exports", () => {
  it("writes Notion CSV with translated headers and kinds", () => {
    const lines = tasksToNotionCsv(tasks, { name: "이름", "kind.gate": "게이트" }).split("\n");
    expect(lines[0]).toBe("이름,Type,Start,End,Phase,Roles,Owner,Status,Notes");
    expect(lines).toContain("게이트: 기획,게이트,2027-02-28,2027-02-28,기획,PD,,,- 재미 검증");
  });

  it("writes Jira CSV with epics for phases and labels", () => {
    const lines = tasksToJiraCsv(tasks).split("\n");
    expect(lines[0]).toBe("Summary,Issue Type,Description,Start date,Due date,Labels,Status");
    const text = tasksToJiraCsv(tasks);
    expect(text).toContain('기획,Epic,"재미 찾기\n\nRoles: PD",2027-01-01,2027-02-28,phase 기획,');
    expect(text).toContain(
      '스프린트 1/3,Task,"Roles: PD, DEV",2027-03-01,2027-03-14,sprint 스프린트,',
    );
  });

  it("writes an iCalendar file with all-day events and folded lines", () => {
    const ics = tasksToIcs(tasks, { calendar: "내 계획", uidBase: "p", stamp: "20270101T000000Z" });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("DTSTART;VALUE=DATE:20270101\r\nDTEND;VALUE=DATE:20270301");
    expect(ics).not.toContain("산출물");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(8);
    for (const line of ics.split("\r\n"))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});

describe("work items in exports", () => {
  const tracked: Plan = {
    ...plan,
    progress: {
      tasks: [
        {
          id: "task-1",
          phase: "pre",
          title: "콘셉트",
          owner: "coder",
          status: "doing",
          due: "2027-01-20",
        },
        { id: "task-2", phase: "sprint", title: "빌드", status: "todo" },
      ],
    },
  };
  const items = planTasks(tracked, result, org, process, labels);
  const work = items.filter((t) => t.kind === "work");

  it("are due on their own date, or at their phase's end, with owner and status", () => {
    expect(work).toEqual([
      {
        kind: "work",
        title: "콘셉트",
        start: "2027-01-20",
        end: "2027-01-20",
        phase: "기획",
        roles: ["DEV"],
        notes: "",
        owner: "프로그래머",
        status: "doing",
      },
      {
        kind: "work",
        title: "빌드",
        start: "2027-04-11",
        end: "2027-04-11",
        phase: "스프린트",
        roles: [],
        notes: "",
        status: "todo",
      },
    ]);
  });

  it("carry owner and status into Notion and Jira, and owner into the calendar", () => {
    expect(tasksToNotionCsv(work, { "status.doing": "진행 중" })).toContain(
      "콘셉트,work,2027-01-20,2027-01-20,기획,DEV,프로그래머,진행 중,",
    );
    expect(tasksToJiraCsv(work)).toContain(
      '콘셉트,Task,"Owner: 프로그래머\n\nRoles: DEV",2027-01-20,2027-01-20,work 기획,In Progress',
    );
    const ics = tasksToIcs(work, { calendar: "c", uidBase: "p", stamp: "20270101T000000Z" });
    expect(ics).toContain("SUMMARY:콘셉트\r\nDESCRIPTION:프로그래머\\nDEV");
  });
});
