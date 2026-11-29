import type { Org, Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import {
  addCustomRole,
  removeCustomRole,
  rolesForOrg,
  uniqueCustomRoleId,
  updateCustomRole,
  usedCustomRoleIds,
} from "./custom-roles";
import { parseOrgYaml, serializeOrg } from "./org-file";
import { checkReferences } from "./references";

const role = (id: string, extra: Partial<Role> = {}): Role => ({
  schemaVersion: 1,
  id,
  name: { ko: id },
  discipline: "art",
  summary: { ko: id },
  ...extra,
});
const library = [role("art-team", { isGroup: true }), role("modeler", { memberOf: "art-team" })];
const libraryById = new Map(library.map((r) => [r.id, r]));

const org: Org = {
  schemaVersion: 1,
  id: "mine",
  name: { ko: "mine" },
  nodes: [
    {
      id: "art",
      role: "art-team",
      level: "simple",
      children: [{ id: "toon", role: "custom-1", level: "detailed" }],
    },
  ],
  customRoles: [
    { id: "custom-1", name: { ko: "툰 셰이딩 아티스트" }, discipline: "art", memberOf: "art-team" },
    { id: "custom-2", name: { ko: "커뮤니티팀" }, discipline: "live-ops", isGroup: true },
  ],
};

describe("custom roles", () => {
  it("merges custom roles into the library for one chart", () => {
    const roles = rolesForOrg(org, libraryById);
    expect(roles.get("custom-1")).toMatchObject({
      name: { ko: "툰 셰이딩 아티스트" },
      memberOf: "art-team",
      summary: {},
    });
    expect(roles.get("custom-2")?.isGroup).toBe(true);
    expect(rolesForOrg({ ...org, customRoles: [] }, libraryById)).toBe(libraryById);
  });

  it("passes reference checks, and reports clashes and bad teams", () => {
    expect(checkReferences({ roles: library, orgs: [org], processes: [] })).toEqual([]);
    const bad: Org = {
      ...org,
      customRoles: [
        { id: "modeler", name: { ko: "x" }, discipline: "art" },
        { id: "custom-1", name: { ko: "y" }, discipline: "art", memberOf: "modeler" },
        { id: "custom-1", name: { ko: "z" }, discipline: "art" },
      ],
    };
    const messages = checkReferences({ roles: library, orgs: [bad], processes: [] }).map(
      (i) => i.message,
    );
    expect(messages).toContain('custom role id "modeler" clashes with a library role');
    expect(messages).toContain('duplicate custom role id "custom-1"');
    expect(messages).toContain('memberOf "modeler" is not a team (isGroup)');
  });

  it("reports a node using an unknown role", () => {
    const { customRoles: _drop, ...withoutCustom } = org;
    const issues = checkReferences({ roles: library, orgs: [withoutCustom], processes: [] });
    expect(issues.map((i) => i.message)).toEqual(['role "custom-1" does not exist']);
  });

  it("adds, updates, and removes custom roles", () => {
    expect(uniqueCustomRoleId(org, libraryById)).toBe("custom-3");
    const added = addCustomRole(org, { id: "custom-3", name: { ko: "새 역할" }, discipline: "qa" });
    expect(added.customRoles).toHaveLength(3);
    expect(() => addCustomRole(added, { id: "custom-3", name: {}, discipline: "qa" })).toThrow();

    const updated = updateCustomRole(added, "custom-3", {
      name: { ko: "바뀐 역할" },
      summary: null,
    });
    expect(updated.customRoles?.[2]).toEqual({
      id: "custom-3",
      name: { ko: "바뀐 역할" },
      discipline: "qa",
    });

    expect(usedCustomRoleIds(org)).toEqual(new Set(["custom-1"]));
    expect(() => removeCustomRole(org, "custom-1")).toThrow(/used by a node/);
    const removed = removeCustomRole(removeCustomRole(org, "custom-2"), "custom-2");
    expect(removed.customRoles).toHaveLength(1);
    expect(
      removeCustomRole(
        {
          ...org,
          customRoles: [{ id: "custom-2", name: { ko: "팀" }, discipline: "qa", isGroup: true }],
        },
        "custom-2",
      ).customRoles,
    ).toBeUndefined();
  });

  it("round-trips through a YAML file without reference issues", () => {
    const result = parseOrgYaml(serializeOrg(org), library);
    expect(result.ok).toBe(true);
    expect(result.referenceIssues).toEqual([]);
    if (result.ok) expect(result.org.customRoles).toEqual(org.customRoles);
  });
});
