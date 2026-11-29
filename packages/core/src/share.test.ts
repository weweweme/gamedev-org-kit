import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Org } from "@gamedev-org-kit/schema";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { decodeShare, encodeShare, hasPeople, shareTokenFromHash, stripPeople } from "./share";

const org: Org = {
  schemaVersion: 1,
  id: "mine",
  name: { ko: "우리 팀" },
  nodes: [
    {
      id: "pd",
      role: "producer",
      level: "simple",
      people: [{ name: "김하나" }],
      children: [
        {
          id: "ta",
          role: "technical-artist",
          level: "simple",
          people: [{ name: "Alex", title: "Lead" }],
        },
      ],
    },
  ],
};

describe("share links", () => {
  it("round-trips a chart through a URL-safe token", async () => {
    const token = await encodeShare(org);
    expect(token).toMatch(/^1\.[A-Za-z0-9_-]+$/);
    expect(await decodeShare(token)).toEqual(org);
  });

  it("keeps a large template short enough for a URL", async () => {
    const large = parse(
      readFileSync(join(import.meta.dirname, "../../../data/orgs/large.yaml"), "utf8"),
    ) as Org;
    const token = await encodeShare(large);
    expect(token.length).toBeLessThan(JSON.stringify(large).length / 2);
    expect(await decodeShare(token)).toEqual(large);
  });

  it("rejects unknown versions and broken data", async () => {
    await expect(decodeShare("2.abc")).rejects.toThrow(/version/);
    await expect(decodeShare("1.not-deflate")).rejects.toThrow();
  });

  it("strips people", () => {
    expect(hasPeople(org)).toBe(true);
    const stripped = stripPeople(org);
    expect(hasPeople(stripped)).toBe(false);
    expect(stripped.nodes[0]?.children?.[0]).toEqual({
      id: "ta",
      role: "technical-artist",
      level: "simple",
    });
    expect(hasPeople(org)).toBe(true);
  });

  it("reads the token from a URL fragment", () => {
    expect(shareTokenFromHash("#share=1.abc")).toBe("1.abc");
    expect(shareTokenFromHash("#other=1")).toBeUndefined();
    expect(shareTokenFromHash("")).toBeUndefined();
  });
});
