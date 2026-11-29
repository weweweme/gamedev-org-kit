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
