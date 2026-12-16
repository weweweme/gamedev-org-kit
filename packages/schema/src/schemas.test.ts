import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import type { DocumentKind } from "./types";
import { createSchemaValidator } from "./validator";

const examplesDir = join(import.meta.dirname, "..", "examples");
const validate = createSchemaValidator();

describe("example files", () => {
  const examples = readdirSync(examplesDir).filter((file) => file.endsWith(".yaml"));

  it.each(examples)("%s is valid", (file) => {
    const kind = file.split(".")[0] as DocumentKind;
    const data = parse(readFileSync(join(examplesDir, file), "utf8"));
    expect(validate(kind, data)).toEqual([]);
  });
});

describe("localized messages", () => {
  it("returns Korean messages with locale ko", () => {
    const ko = createSchemaValidator({ locale: "ko" });
    const issues = ko("role", { schemaVersion: 1, id: "x", name: { ko: "x" }, discipline: "art" });
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.some((issue) => /[가-힣]/.test(issue.message))).toBe(true);
  });
});

describe("role schema rejects invalid data", () => {
  const base = {
    schemaVersion: 1,
    id: "x",
    name: { ko: "x" },
    discipline: "art",
    summary: { ko: "x" },
  };
  const cases: [string, Record<string, unknown>][] = [
    ["non kebab-case id", { ...base, id: "Bad_ID" }],
    ["empty localized text", { ...base, name: {} }],
    ["unknown discipline", { ...base, discipline: "marketing" }],
    ["unknown field (typo)", { ...base, discpline: "art" }],
    ["wrong schemaVersion", { ...base, schemaVersion: 2 }],
    ["non kebab-case memberOf", { ...base, memberOf: "Art Team" }],
  ];

  it.each(cases)("%s", (_label, data) => {
    expect(validate("role", data)).not.toEqual([]);
  });
});

describe("org schema custom roles", () => {
  const org = {
    schemaVersion: 1,
    id: "x",
    name: { ko: "x" },
    nodes: [{ id: "a", role: "my-role", level: "simple" }],
  };
  it("rejects a custom role without a discipline or with unknown fields", () => {
    expect(
      validate("org", { ...org, customRoles: [{ id: "my-role", name: { ko: "x" } }] }),
    ).not.toEqual([]);
    expect(
      validate("org", {
        ...org,
        customRoles: [{ id: "my-role", name: { ko: "x" }, discipline: "art", careerPaths: [] }],
      }),
    ).not.toEqual([]);
    expect(
      validate("org", {
        ...org,
        customRoles: [{ id: "my-role", name: { ko: "x" }, discipline: "unknown" }],
      }),
    ).not.toEqual([]);
  });
});

describe("plan progress", () => {
  const plan = {
    schemaVersion: 1,
    id: "p",
    name: { ko: "p" },
    org: "solo",
    process: "milestone",
    start: "2027-01",
    phases: [{ phase: "a", months: 1 }],
  };
  it("accepts finished phases and monthly spending", () => {
    expect(
      validate("plan", {
        ...plan,
        progress: {
          phases: [{ phase: "a", done: "2027-02-03" }],
          spending: [{ month: "2027-01", amount: 1000 }],
          tasks: [
            { id: "task-1", phase: "a", title: "Core loop", owner: "lead", status: "doing" },
            { id: "task-2", phase: "a", title: "Playtest", status: "todo", due: "2027-02-01" },
          ],
        },
      }),
    ).toEqual([]);
  });
  it.each([
    ["a date without a day", { phases: [{ phase: "a", done: "2027-02" }] }],
    ["a month out of range", { spending: [{ month: "2027-13", amount: 1 }] }],
    ["a negative amount", { spending: [{ month: "2027-01", amount: -1 }] }],
    ["an unknown field", { forecast: "late" }],
    ["a work item status", { tasks: [{ id: "t", phase: "a", title: "x", status: "blocked" }] }],
    ["an empty work item title", { tasks: [{ id: "t", phase: "a", title: "", status: "todo" }] }],
    [
      "a bad due date",
      { tasks: [{ id: "t", phase: "a", title: "x", status: "todo", due: "soon" }] },
    ],
  ])("rejects %s", (_label, progress) => {
    expect(validate("plan", { ...plan, progress })).not.toEqual([]);
  });
});
