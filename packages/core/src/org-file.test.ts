import type { Org, Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { checkOrg, ORG_SCHEMA_URL, parseOrgYaml, serializeOrg } from "./org-file";

const roles: Role[] = [
  {
    schemaVersion: 1,
    id: "producer",
    name: { ko: "PD" },
    discipline: "leadership",
    summary: { ko: "x" },
  },
  { schemaVersion: 1, id: "qa-tester", name: { ko: "QA" }, discipline: "qa", summary: { ko: "x" } },
];

const org: Org = {
  schemaVersion: 1,
  id: "my-team",
  name: { ko: "우리 팀" },
  nodes: [
    {
      id: "producer",
      role: "producer",
      level: "simple",
      headcount: 1,
      children: [{ id: "qa", role: "qa-tester", level: "detailed", notes: { ko: "메모" } }],
    },
  ],
};

describe("serializeOrg / parseOrgYaml", () => {
  it("round-trips an org chart", () => {
    const text = serializeOrg(org);
    expect(text.startsWith(`# yaml-language-server: $schema=${ORG_SCHEMA_URL}`)).toBe(true);
    const result = parseOrgYaml(text, roles);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.org).toEqual(org);
    expect(result.schemaIssues).toEqual([]);
    expect(result.referenceIssues).toEqual([]);
  });

  it("rejects text that is not YAML", () => {
    const result = parseOrgYaml("nodes: [unclosed", roles);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBeTruthy();
  });

  it("rejects a file that fails the schema", () => {
    const result = parseOrgYaml(
      "schemaVersion: 1\nid: Bad Id\nname: { ko: x }\nnodes: []\n",
      roles,
    );
    expect(result.ok).toBe(false);
    expect(result.schemaIssues.length).toBeGreaterThan(0);
  });

  it("loads but reports unknown roles", () => {
    const text = serializeOrg({
      ...org,
      nodes: [{ id: "x", role: "unknown-role", level: "simple" }],
    });
    const result = parseOrgYaml(text, roles);
    expect(result.ok).toBe(true);
    expect(result.referenceIssues.map((i) => i.message)).toEqual([
      'role "unknown-role" does not exist',
    ]);
  });
});

describe("checkOrg", () => {
  it("passes a valid chart", () => {
    expect(checkOrg(org, roles)).toEqual({ schemaIssues: [], referenceIssues: [] });
  });
});
