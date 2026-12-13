import { describe, expect, it } from "vitest";
import { contentHash, planSync, type SyncState, splitSyncKey, syncedBase, syncKey } from "./sync";

const e = (hash: string | undefined, updatedAt = 1) => ({ hash, updatedAt });

describe("sync keys and hashes", () => {
  it("round-trips keys, including ids with slashes", () => {
    expect(splitSyncKey(syncKey("plan", "a/b"))).toEqual({ kind: "plan", id: "a/b" });
  });

  it("hashes equal content equally and different content differently", () => {
    expect(contentHash({ a: 1 })).toBe(contentHash({ a: 1 }));
    expect(contentHash({ a: 1 })).not.toBe(contentHash({ a: 2 }));
    expect(contentHash({ a: 1 })).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe("planSync", () => {
  it("does nothing when both sides match", () => {
    expect(planSync({ "org/a": e("1") }, { "org/a": e("1", 5) }, {})).toEqual([]);
  });

  it("pushes local edits and new documents, pulls remote ones", () => {
    const base: SyncState = { "org/a": e("1"), "org/b": e("1") };
    const local: SyncState = { "org/a": e("2"), "org/b": e("1"), "plan/new": e("9") };
    const remote: SyncState = { "org/a": e("1"), "org/b": e("3"), "process/theirs": e("7") };
    expect(planSync(local, remote, base)).toEqual([
      { type: "push", key: "org/a" },
      { type: "pull", key: "org/b" },
      { type: "push", key: "plan/new" },
      { type: "pull", key: "process/theirs" },
    ]);
  });

  it("passes deletions both ways", () => {
    const base: SyncState = { "org/a": e("1"), "org/b": e("1") };
    const local: SyncState = { "org/b": e("1") };
    const remote: SyncState = { "org/a": e("1"), "org/b": e(undefined, 3) };
    expect(planSync(local, remote, base)).toEqual([
      { type: "delete-remote", key: "org/a" },
      { type: "delete-local", key: "org/b" },
    ]);
  });

  it("keeps an edit over a deletion on the other side", () => {
    const base: SyncState = { "org/a": e("1"), "org/b": e("1") };
    const local: SyncState = { "org/a": e("2") };
    const remote: SyncState = { "org/a": e(undefined), "org/b": e("3") };
    expect(planSync(local, remote, base)).toEqual([
      { type: "push", key: "org/a" },
      { type: "pull", key: "org/b" },
    ]);
  });

  it("lets the newer edit win when both sides changed", () => {
    const base: SyncState = { "org/a": e("1"), "org/b": e("1") };
    const local: SyncState = { "org/a": e("2", 10), "org/b": e("2", 10) };
    const remote: SyncState = { "org/a": e("3", 5), "org/b": e("3", 20) };
    expect(planSync(local, remote, base)).toEqual([
      { type: "conflict", key: "org/a", winner: "local" },
      { type: "conflict", key: "org/b", winner: "remote" },
    ]);
  });

  it("treats a first sync of differing copies as a conflict, not an overwrite", () => {
    expect(planSync({ "org/a": e("2", 1) }, { "org/a": e("3", 2) }, {})).toEqual([
      { type: "conflict", key: "org/a", winner: "remote" },
    ]);
  });
});

describe("syncedBase", () => {
  it("remembers what both sides hold after the sync", () => {
    const base: SyncState = { "org/a": e("1"), "org/b": e("1"), "org/c": e("1") };
    const local: SyncState = { "org/a": e("2", 4), "org/c": e("1") };
    const remote: SyncState = { "org/a": e("1"), "org/b": e("1"), "org/c": e("5", 6) };
    const actions = planSync(local, remote, base);
    const next = syncedBase(local, remote, actions);
    expect(next["org/a"]).toEqual(e("2", 4));
    expect(next["org/b"]?.hash).toBeUndefined();
    expect(next["org/c"]).toEqual(e("5", 6));
    // Syncing again changes nothing.
    const after: SyncState = { "org/a": e("2", 4), "org/c": e("5", 6) };
    expect(planSync(after, next, next)).toEqual([]);
  });
});
