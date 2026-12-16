/**
 * Checks every YAML file in the repository's data/ directory (checkDataFiles): YAML syntax, the
 * JSON Schema of its folder, the file name against the id, and cross-file references. Runs in CI,
 * so a broken data PR fails before review; there the problems are also written out as GitHub
 * notes (see the "Data notes" step in ci.yml) so they show on the pull request's lines.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkDataFiles, dataIssueAnnotations } from "./data-check";

const root = join(import.meta.dirname, "..", "..", "..");
const files = ["roles", "orgs", "processes"].flatMap((folder) =>
  readdirSync(join(root, "data", folder))
    .filter((name) => name.endsWith(".yaml"))
    .map((name) => {
      const path = `data/${folder}/${name}`;
      return { path, text: readFileSync(join(root, path), "utf8") };
    }),
);

describe("data/", () => {
  it("has templates in every folder", () => {
    for (const folder of ["roles", "orgs", "processes"])
      expect(files.some((f) => f.path.startsWith(`data/${folder}/`))).toBe(true);
  });

  it("passes every check", () => {
    const issues = checkDataFiles(files);
    if (process.env.GITHUB_ACTIONS)
      writeFileSync(
        join(import.meta.dirname, "..", "data-check.txt"),
        dataIssueAnnotations(issues),
      );
    expect(issues.map((i) => `${i.path}${i.line ? `:${i.line}` : ""} ${i.message}`)).toEqual([]);
  });
});
