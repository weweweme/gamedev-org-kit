/**
 * Validates every YAML file in the repository's data/ directory:
 * 1. JSON Schema per folder (roles → role, orgs → org, processes → process)
 * 2. Cross-file references (checkReferences)
 * Runs in CI, so a broken data PR fails before review.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  createSchemaValidator,
  type DocumentKind,
  type Org,
  type Process,
  type Role,
} from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { checkReferences } from "./references";

const dataDir = join(import.meta.dirname, "..", "..", "..", "data");
const folders: Record<Exclude<DocumentKind, "plan">, string> = {
  role: "roles",
  org: "orgs",
  process: "processes",
};
const validate = createSchemaValidator();

function load(kind: keyof typeof folders) {
  const dir = join(dataDir, folders[kind]);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(".yaml"))
    .map((file) => ({
      file,
      data: parse(readFileSync(join(dir, file), "utf8")) as { id?: string },
    }));
}

const files = {
  role: load("role"),
  org: load("org"),
  process: load("process"),
};

describe.each(Object.entries(files))("data/%s", (kind, entries) => {
  if (entries.length === 0) {
    it.skip("no files yet", () => {});
    return;
  }

  it.each(entries)("$file matches the schema", ({ data }) => {
    expect(validate(kind as DocumentKind, data)).toEqual([]);
  });

  it.each(entries)("$file name matches its id", ({ file, data }) => {
    expect(file).toBe(`${data.id}.yaml`);
  });
});

describe("data references", () => {
  it("all cross-file references resolve", () => {
    const issues = checkReferences({
      roles: files.role.map(({ data }) => data as Role),
      orgs: files.org.map(({ data }) => data as Org),
      processes: files.process.map(({ data }) => data as Process),
    });
    expect(issues).toEqual([]);
  });
});
