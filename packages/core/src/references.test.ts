import type { Org, Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { checkReferences } from "./references";

const role = (id: string, extra: Partial<Role> = {}): Role => ({
  schemaVersion: 1,
  id,
  name: { ko: id },
  discipline: "art",
  summary: { ko: id },
  ...extra,
});

const org = (nodes: Org["nodes"], variants?: Org["variants"]): Org => ({
  schemaVersion: 1,
  id: "test",
  name: { ko: "test" },
  nodes,
  ...(variants ? { variants } : {}),
});

describe("checkReferences", () => {
  it("passes for consistent data", () => {
    const roles = [
      role("art-team", { isGroup: true }),
      role("modeler", { memberOf: "art-team", careerPaths: ["lead"] }),
      role("lead", { collaborates: [{ role: "modeler" }] }),
    ];
    const orgs = [
      org(
        [
          {
            id: "a",
            role: "art-team",
            level: "simple",
            children: [{ id: "m", role: "modeler", level: "detailed" }],
          },
        ],
        [{ id: "v", name: { ko: "v" }, parentOverrides: { m: null } }],
      ),
    ];
    expect(checkReferences({ roles, orgs, processes: [] })).toEqual([]);
  });

  it("reports missing and invalid references", () => {
    const roles = [
      role("modeler", { memberOf: "ghost-team", careerPaths: ["modeler", "nobody"] }),
      role("not-a-team"),
      role("artist", { memberOf: "not-a-team", collaborates: [{ role: "ghost" }] }),
    ];
    const orgs = [
      org(
        [
          { id: "x", role: "missing-role", level: "simple" },
          { id: "x", role: "modeler", level: "simple" },
          { id: "y", role: "artist", level: "simple", alsoCovers: ["artist", "ghost-hat"] },
        ],
        [{ id: "v", name: { ko: "v" }, parentOverrides: { nope: "x", x: "x" } }],
      ),
    ];
    const messages = checkReferences({ roles, orgs, processes: [] }).map((issue) => issue.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        'memberOf "ghost-team" does not exist',
        "careerPaths includes itself",
        'careerPaths "nobody" does not exist',
        'memberOf "not-a-team" is not a team (isGroup)',
        'collaborates.role "ghost" does not exist',
        'role "missing-role" does not exist',
        'duplicate node id "x"',
        'node "nope" does not exist',
        'node "x" cannot be its own parent',
        'alsoCovers repeats the node\'s own role "artist"',
        'alsoCovers role "ghost-hat" does not exist',
      ]),
    );
  });

  it("detects memberOf cycles", () => {
    const roles = [
      role("a", { isGroup: true, memberOf: "b" }),
      role("b", { isGroup: true, memberOf: "a" }),
    ];
    const issues = checkReferences({ roles, orgs: [], processes: [] });
    expect(issues.some((issue) => issue.message.startsWith("memberOf forms a cycle"))).toBe(true);
  });
});
