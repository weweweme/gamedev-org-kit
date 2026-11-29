import type { Org, Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { prepareContribution, slugify } from "./contribution";
import { checkReferences } from "./references";

const role = (id: string, extra: Partial<Role> = {}): Role => ({
  schemaVersion: 1,
  id,
  name: { ko: id },
  discipline: "art",
  summary: { ko: id },
  ...extra,
});
const library = [
  role("art-team", { isGroup: true }),
  role("producer", { discipline: "leadership" }),
];
const libraryById = new Map(library.map((r) => [r.id, r]));

const org: Org = {
  schemaVersion: 1,
  id: "our-team",
  name: { ko: "우리 팀" },
  nodes: [
    {
      id: "pd",
      role: "producer",
      level: "simple",
      people: [{ name: "김하나" }],
      children: [
        {
          id: "art",
          role: "art-team",
          level: "simple",
          children: [
            {
              id: "toon",
              role: "custom-1",
              level: "detailed",
              people: [{ name: "A" }, { name: "B" }],
            },
            { id: "pixel", role: "custom-2", level: "detailed" },
            { id: "community", role: "custom-3", level: "detailed" },
          ],
        },
      ],
    },
  ],
  customRoles: [
    {
      id: "custom-1",
      name: { ko: "툰 셰이딩 아티스트", en: "Toon Shading Artist" },
      discipline: "tech-art",
      memberOf: "art-team",
      summary: { ko: "카툰 렌더링" },
    },
    { id: "custom-2", name: { ko: "도트 아티스트" }, discipline: "art", memberOf: "custom-3" },
    { id: "custom-3", name: { ko: "픽셀팀", en: "Producer" }, discipline: "art", isGroup: true },
  ],
};

describe("slugify", () => {
  it("makes kebab-case ids from English names", () => {
    expect(slugify("Toon Shading Artist")).toBe("toon-shading-artist");
    expect(slugify("  UI/UX  Lead! ")).toBe("ui-ux-lead");
    expect(slugify("도트 아티스트")).toBeUndefined();
    expect(slugify(undefined)).toBeUndefined();
  });
});

describe("prepareContribution", () => {
  const result = prepareContribution(org, libraryById);

  it("removes people and custom roles from the chart, renaming node roles", () => {
    expect(JSON.stringify(result.org)).not.toContain("김하나");
    expect(result.org.customRoles).toBeUndefined();
    const art = result.org.nodes[0]?.children?.[0];
    expect(art?.children?.map((n) => n.role)).toEqual([
      "toon-shading-artist",
      "custom-2",
      "custom-3",
    ]);
  });

  it("turns custom roles into library roles", () => {
    expect(result.roles[0]).toEqual({
      schemaVersion: 1,
      id: "toon-shading-artist",
      name: { ko: "툰 셰이딩 아티스트", en: "Toon Shading Artist" },
      discipline: "tech-art",
      memberOf: "art-team",
      summary: { ko: "카툰 렌더링" },
    });
    expect(result.roles[1]).toMatchObject({
      id: "custom-2",
      memberOf: "custom-3",
      summary: { ko: "도트 아티스트" },
    });
  });

  it("warns about what the contributor should check", () => {
    expect(result.warnings).toEqual([
      { kind: "peopleRemoved", count: 3 },
      { kind: "roleRenamed", from: "custom-1", to: "toon-shading-artist" },
      { kind: "roleNeedsId", id: "custom-2" },
      // "producer" is taken by the library, so the English name cannot become the id.
      { kind: "roleNeedsId", id: "custom-3" },
      { kind: "roleNeedsSummary", id: "custom-2" },
      { kind: "roleNeedsSummary", id: "custom-3" },
      { kind: "noSources" },
    ]);
  });

  it("produces files that pass reference checks together with the library", () => {
    expect(
      checkReferences({ roles: [...library, ...result.roles], orgs: [result.org], processes: [] }),
    ).toEqual([]);
  });
});
