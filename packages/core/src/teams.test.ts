import type { Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { buildTeamTree, isInTeam, roleMatches, teamPath } from "./teams";

const role = (id: string, extra: Partial<Role> = {}): Role => ({
  schemaVersion: 1,
  id,
  name: { ko: `${id} 한글`, en: `${id} english` },
  discipline: "art",
  summary: { ko: `${id} 요약` },
  ...extra,
});

const roles = [
  role("art-team", { isGroup: true }),
  role("bg-team", { isGroup: true, memberOf: "art-team" }),
  role("char-team", { isGroup: true, memberOf: "art-team" }),
  role("audio-team", { isGroup: true, discipline: "audio" }),
  role("prop-modeler", { memberOf: "bg-team", aliases: ["Prop Artist"] }),
  role("level-designer", { memberOf: "bg-team" }),
  role("char-modeler", { memberOf: "char-team" }),
  role("ad", { memberOf: "art-team", discipline: "leadership" }),
  role("ta", { discipline: "tech-art" }),
];
const rolesById = new Map(roles.map((r) => [r.id, r]));
const get = (id: string) => rolesById.get(id) as Role;

describe("teamPath", () => {
  it("returns teams from the top down", () => {
    expect(teamPath(get("prop-modeler"), rolesById).map((t) => t.id)).toEqual([
      "art-team",
      "bg-team",
    ]);
    expect(teamPath(get("ta"), rolesById)).toEqual([]);
  });

  it("stops on cycles", () => {
    const a = role("a", { isGroup: true, memberOf: "b" });
    const b = role("b", { isGroup: true, memberOf: "a" });
    const map = new Map([a, b].map((r) => [r.id, r]));
    expect(teamPath(a, map).map((t) => t.id)).toEqual(["b"]);
  });
});

describe("isInTeam", () => {
  it("includes membership through sub-teams", () => {
    expect(isInTeam(get("prop-modeler"), "art-team", rolesById)).toBe(true);
    expect(isInTeam(get("prop-modeler"), "char-team", rolesById)).toBe(false);
  });
});

describe("buildTeamTree", () => {
  it("nests teams and counts members", () => {
    const tree = buildTeamTree(roles);
    expect(tree.map((n) => n.team.id)).toEqual(["art-team", "audio-team"]);
    const art = tree[0];
    expect(art?.children.map((n) => n.team.id)).toEqual(["bg-team", "char-team"]);
    expect(art?.memberCount).toBe(1);
    expect(art?.totalMemberCount).toBe(4);
    expect(art?.children[0]?.memberCount).toBe(2);
    expect(tree[1]?.totalMemberCount).toBe(0);
  });
});

describe("roleMatches", () => {
  it("matches names, aliases, id, and summary, ignoring case and spaces", () => {
    expect(roleMatches(get("prop-modeler"), "prop artist")).toBe(true);
    expect(roleMatches(get("prop-modeler"), "PROP-MODELER")).toBe(true);
    expect(roleMatches(get("prop-modeler"), "한 글")).toBe(true);
    expect(roleMatches(get("prop-modeler"), "요약")).toBe(true);
    expect(roleMatches(get("prop-modeler"), "rigger")).toBe(false);
    expect(roleMatches(get("prop-modeler"), "  ")).toBe(true);
  });
});
