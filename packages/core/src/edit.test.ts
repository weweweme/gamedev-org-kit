import type { Org } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import {
  addNode,
  allNodeIds,
  copyOrg,
  createBlankOrg,
  findNode,
  moveNode,
  removeNode,
  reorderNode,
  uniqueNodeId,
  updateNode,
} from "./edit";

const base: Org = {
  schemaVersion: 1,
  id: "test",
  name: { ko: "테스트" },
  nodes: [
    {
      id: "pd",
      role: "producer",
      level: "simple",
      children: [
        { id: "prog", role: "programming-team", level: "simple" },
        {
          id: "art",
          role: "art-director",
          level: "simple",
          children: [
            { id: "ta", role: "technical-artist", level: "simple" },
            { id: "bg", role: "background-team", level: "simple" },
          ],
        },
      ],
    },
    { id: "qa", role: "qa-team", level: "simple" },
  ],
  variants: [{ id: "v", name: { ko: "v" }, parentOverrides: { ta: "prog", art: null, qa: "bg" } }],
};

const childIds = (org: Org, id: string) => findNode(org, id)?.node.children?.map((c) => c.id) ?? [];

describe("addNode", () => {
  it("adds under a parent with a unique id and detailed level", () => {
    const { org, nodeId } = addNode(base, "art", { role: "technical-artist" });
    expect(nodeId).toBe("technical-artist");
    expect(childIds(org, "art")).toEqual(["ta", "bg", "technical-artist"]);
    expect(findNode(org, nodeId)?.node.level).toBe("detailed");

    const second = addNode(org, "art", { role: "technical-artist" });
    expect(second.nodeId).toBe("technical-artist-2");
  });

  it("adds at the top level as simple", () => {
    const { org, nodeId } = addNode(base, null, { role: "business-team" });
    expect(org.nodes.map((n) => n.id)).toEqual(["pd", "qa", nodeId]);
    expect(findNode(org, nodeId)?.node.level).toBe("simple");
  });

  it("does not mutate the input", () => {
    const before = JSON.stringify(base);
    addNode(base, "pd", { role: "design-team" });
    expect(JSON.stringify(base)).toBe(before);
  });
});

describe("removeNode", () => {
  it("removes the subtree and cleans variant overrides", () => {
    const org = removeNode(base, "art");
    expect(allNodeIds(org)).toEqual(["pd", "prog", "qa"]);
    expect(org.variants?.[0]?.parentOverrides).toEqual({});
  });

  it("drops a leaf parent child list when it becomes empty", () => {
    const org = removeNode(base, "prog");
    const again = removeNode(org, "art");
    expect(findNode(again, "pd")?.node.children).toBeUndefined();
  });

  it("refuses to remove the last top-level node", () => {
    const single = createBlankOrg("x", { ko: "x" });
    expect(() => removeNode(single, "producer")).toThrow();
  });
});

describe("moveNode", () => {
  it("moves a node under a new parent", () => {
    const org = moveNode(base, "ta", "prog");
    expect(childIds(org, "prog")).toEqual(["ta"]);
    expect(childIds(org, "art")).toEqual(["bg"]);
  });

  it("moves a node to the top level", () => {
    const org = moveNode(base, "art", null);
    expect(org.nodes.map((n) => n.id)).toEqual(["pd", "qa", "art"]);
  });

  it("refuses to move into its own subtree", () => {
    expect(() => moveNode(base, "pd", "bg")).toThrow();
    expect(() => moveNode(base, "art", "art")).toThrow();
  });
});

describe("reorderNode", () => {
  it("swaps with a sibling and ignores moves past the ends", () => {
    expect(childIds(reorderNode(base, "bg", -1), "art")).toEqual(["bg", "ta"]);
    expect(reorderNode(base, "ta", -1)).toBe(base);
    expect(reorderNode(base, "bg", 1)).toBe(base);
  });
});

describe("updateNode", () => {
  it("sets and clears optional fields", () => {
    let org = updateNode(base, "ta", {
      label: { ko: "TA 리드" },
      level: "detailed",
      optional: true,
      headcount: 2.7,
      notes: { ko: "메모" },
    });
    let node = findNode(org, "ta")?.node;
    expect(node).toMatchObject({
      label: { ko: "TA 리드" },
      level: "detailed",
      optional: true,
      headcount: 2,
    });

    org = updateNode(org, "ta", { label: null, optional: false, headcount: null, notes: {} });
    node = findNode(org, "ta")?.node;
    expect(node).toEqual({ id: "ta", role: "technical-artist", level: "detailed" });
  });

  it("sets alsoCovers without duplicates or the node's own role", () => {
    let org = updateNode(base, "ta", {
      alsoCovers: ["vfx-artist", "technical-artist", "vfx-artist", "rigger"],
    });
    expect(findNode(org, "ta")?.node.alsoCovers).toEqual(["vfx-artist", "rigger"]);
    org = updateNode(org, "ta", { alsoCovers: [] });
    expect(findNode(org, "ta")?.node.alsoCovers).toBeUndefined();
  });

  it("assigns people, drops empty titles, and clears them with an empty list", () => {
    let org = updateNode(base, "ta", {
      people: [
        { name: "김하나", title: "리드" },
        { name: "Alex", title: "" },
      ],
    });
    expect(findNode(org, "ta")?.node.people).toEqual([
      { name: "김하나", title: "리드" },
      { name: "Alex" },
    ]);
    org = updateNode(org, "ta", { people: [] });
    expect(findNode(org, "ta")?.node.people).toBeUndefined();
  });
});

describe("helpers", () => {
  it("uniqueNodeId appends a counter only when needed", () => {
    expect(uniqueNodeId(base, "new")).toBe("new");
    expect(uniqueNodeId(base, "pd")).toBe("pd-2");
  });

  it("copyOrg keeps structure with a new id and name", () => {
    const copy = copyOrg(base, "my-team", { ko: "우리 팀" });
    expect(copy.id).toBe("my-team");
    expect(copy.name).toEqual({ ko: "우리 팀" });
    expect(allNodeIds(copy)).toEqual(allNodeIds(base));
    expect(base.id).toBe("test");
  });
});
