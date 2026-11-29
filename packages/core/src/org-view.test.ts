import type { Org, Role } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { buildOrgView, pickText } from "./org-view";

const role = (id: string, extra: Partial<Role> = {}): Role => ({
  schemaVersion: 1,
  id,
  name: { ko: `${id}-ko`, en: `${id}-en` },
  discipline: "art",
  summary: { ko: id },
  ...extra,
});

const roles = new Map(
  [
    role("pd", { discipline: "leadership" }),
    role("art-team", { isGroup: true }),
    role("bg-team", { isGroup: true }),
    role("modeler"),
    role("ta", { discipline: "tech-art" }),
    role("prog-team", { isGroup: true, discipline: "programming" }),
  ].map((r) => [r.id, r]),
);

const org: Org = {
  schemaVersion: 1,
  id: "test",
  name: { ko: "test" },
  nodes: [
    {
      id: "pd",
      role: "pd",
      level: "simple",
      children: [
        { id: "prog", role: "prog-team", level: "simple" },
        {
          id: "art",
          role: "art-team",
          level: "simple",
          label: { ko: "아트팀 (AD)" },
          children: [
            { id: "ta", role: "ta", level: "simple" },
            {
              id: "bg",
              role: "bg-team",
              level: "detailed",
              children: [{ id: "prop", role: "modeler", level: "simple", optional: true }],
            },
          ],
        },
      ],
    },
  ],
  variants: [
    { id: "ta-prog", name: { ko: "TA 프로그래밍" }, parentOverrides: { ta: "prog" } },
    { id: "art-root", name: { ko: "아트 분리" }, parentOverrides: { art: null } },
  ],
};

const edgePairs = (view: ReturnType<typeof buildOrgView>) =>
  view.edges.map((edge) => `${edge.source}>${edge.target}`).sort();

describe("buildOrgView", () => {
  it("shows every node in the detailed view", () => {
    const view = buildOrgView(org, roles, { detail: "detailed" });
    expect(view.nodes.map((n) => n.id)).toEqual(["pd", "prog", "art", "ta", "bg", "prop"]);
    expect(edgePairs(view)).toEqual(["art>bg", "art>ta", "bg>prop", "pd>art", "pd>prog"]);
  });

  it("hides detailed nodes and reconnects simple children to the nearest visible ancestor", () => {
    const view = buildOrgView(org, roles, { detail: "simple" });
    expect(view.nodes.map((n) => n.id)).toEqual(["pd", "prog", "art", "ta", "prop"]);
    expect(edgePairs(view)).toContain("art>prop");
  });

  it("applies variant parent overrides", () => {
    const taProg = buildOrgView(org, roles, { detail: "detailed", variantId: "ta-prog" });
    expect(edgePairs(taProg)).toContain("prog>ta");
    expect(edgePairs(taProg)).not.toContain("art>ta");

    const artRoot = buildOrgView(org, roles, { detail: "simple", variantId: "art-root" });
    expect(artRoot.nodes.find((n) => n.id === "art")?.depth).toBe(0);
    expect(edgePairs(artRoot)).not.toContain("pd>art");
  });

  it("fills labels, discipline, flags, depth, and child counts", () => {
    const view = buildOrgView(org, roles, { detail: "detailed" });
    const byId = new Map(view.nodes.map((n) => [n.id, n]));
    expect(byId.get("art")?.label).toEqual({ ko: "아트팀 (AD)" });
    expect(byId.get("ta")?.label).toEqual({ ko: "ta-ko", en: "ta-en" });
    expect(byId.get("ta")?.discipline).toBe("tech-art");
    expect(byId.get("bg")?.isGroup).toBe(true);
    expect(byId.get("prop")?.optional).toBe(true);
    expect(byId.get("prop")?.depth).toBe(3);
    expect(byId.get("art")?.childCount).toBe(2);
  });

  it("hides descendants of collapsed nodes but keeps their counts", () => {
    const view = buildOrgView(org, roles, { detail: "detailed", collapsed: new Set(["art"]) });
    expect(view.nodes.map((n) => n.id)).toEqual(["pd", "prog", "art"]);
    expect(edgePairs(view)).toEqual(["pd>art", "pd>prog"]);
    const art = view.nodes.find((n) => n.id === "art");
    expect(art?.collapsed).toBe(true);
    expect(art?.childCount).toBe(2);
    expect(art?.descendantCount).toBe(3);
  });

  it("ignores collapse on leaf nodes and unknown ids", () => {
    const view = buildOrgView(org, roles, {
      detail: "detailed",
      collapsed: new Set(["prop", "nope"]),
    });
    expect(view.nodes).toHaveLength(6);
    expect(view.nodes.find((n) => n.id === "prop")?.collapsed).toBe(false);
  });

  it("reports headcount and sums it over visible descendants", () => {
    const withCounts: Org = {
      ...org,
      nodes: [
        {
          id: "art",
          role: "art-team",
          level: "simple",
          headcount: 1,
          children: [
            { id: "ta", role: "ta", level: "simple", headcount: 2 },
            {
              id: "bg",
              role: "bg-team",
              level: "detailed",
              children: [{ id: "prop", role: "modeler", level: "detailed", headcount: 5 }],
            },
          ],
        },
      ],
      variants: [],
    };
    const detailed = buildOrgView(withCounts, roles, { detail: "detailed" });
    const byId = new Map(detailed.nodes.map((n) => [n.id, n]));
    expect(byId.get("ta")?.headcount).toBe(2);
    expect(byId.get("bg")?.headcount).toBeUndefined();
    expect(byId.get("bg")?.totalHeadcount).toBe(5);
    expect(byId.get("art")?.totalHeadcount).toBe(8);

    const simple = buildOrgView(withCounts, roles, { detail: "simple" });
    // Hidden detailed nodes still count toward the visible ancestor's total.
    expect(simple.nodes.find((n) => n.id === "art")?.totalHeadcount).toBe(8);
  });

  it("throws on an unknown variant", () => {
    expect(() => buildOrgView(org, roles, { detail: "simple", variantId: "nope" })).toThrow();
  });
});

describe("pickText", () => {
  it("falls back from the requested language to ko, en, then any", () => {
    expect(pickText({ ko: "가", en: "a" }, "en")).toBe("a");
    expect(pickText({ ko: "가" }, "en")).toBe("가");
    expect(pickText({ en: "a" }, "ja")).toBe("a");
    expect(pickText({ fr: "f" }, "ja")).toBe("f");
    expect(pickText(undefined, "ko")).toBe("");
  });
});
