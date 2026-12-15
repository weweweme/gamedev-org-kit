import { beforeEach, describe, expect, it } from "vitest";
import { freshDb } from "./db";

let t: Awaited<ReturnType<typeof freshDb>>;
let alice: string;
let bob: string;
let aliceTeam: string;

beforeEach(async () => {
  t = await freshDb();
  alice = await t.signUp("alice@example.com");
  bob = await t.signUp("bob@example.com");
  aliceTeam =
    (await t.one<{ id: string }>("select id from teams where created_by = $1", [alice]))?.id ?? "";
});

const save = (team: string, slug: string, content: unknown, version: number | null) =>
  t.one<{ v: number }>("select save_document($1, 'plan', $2, $3, $4) as v", [
    team,
    slug,
    JSON.stringify(content),
    version,
  ]);

describe("sign-up", () => {
  it("gives every user a personal team they own", async () => {
    const teams = await t.as(alice, () =>
      t.rows<{ name: string; personal: boolean }>("select name, personal from teams"),
    );
    expect(teams).toEqual([{ name: "My workspace", personal: true }]);
    const members = await t.as(alice, () =>
      t.rows<{ role: string }>("select role from team_members"),
    );
    expect(members).toEqual([{ role: "owner" }]);
  });
});

describe("documents", () => {
  it("saves with versions and refuses a stale save", async () => {
    await t.as(alice, async () => {
      expect((await save(aliceTeam, "p1", { a: 1 }, null))?.v).toBe(1);
      expect((await save(aliceTeam, "p1", { a: 2 }, 1))?.v).toBe(2);
      await expect(save(aliceTeam, "p1", { a: 3 }, 1)).rejects.toThrow("conflict");
      await expect(save(aliceTeam, "p1", { a: 3 }, null)).rejects.toThrow("conflict");
      const doc = await t.one<{ content: { a: number }; version: number }>(
        "select content, version from documents",
      );
      expect(doc).toEqual({ content: { a: 2 }, version: 2 });
    });
  });

  it("keeps a team's documents from everyone outside it", async () => {
    await t.as(alice, () => save(aliceTeam, "secret", { s: 1 }, null));
    await t.as(bob, async () => {
      expect(await t.rows("select * from documents")).toEqual([]);
      expect(await t.rows("select * from teams where id = $1", [aliceTeam])).toEqual([]);
      await expect(save(aliceTeam, "secret", { s: 2 }, 1)).rejects.toThrow("forbidden");
      await expect(
        t.rows(
          "insert into documents (team_id, kind, slug, content) values ($1, 'plan', 'x', '{}')",
          [aliceTeam],
        ),
      ).rejects.toThrow();
    });
  });

  it("marks deletions as tombstones with a new version", async () => {
    await t.as(alice, async () => {
      await save(aliceTeam, "p1", { a: 1 }, null);
      await expect(
        t.one("select delete_document($1, 'plan', 'p1', 0)", [aliceTeam]),
      ).rejects.toThrow("conflict");
      await t.one("select delete_document($1, 'plan', 'p1', 1)", [aliceTeam]);
      expect(await t.one("select deleted, version from documents")).toEqual({
        deleted: true,
        version: 2,
      });
      // Saving again brings it back.
      expect((await save(aliceTeam, "p1", { a: 9 }, 2))?.v).toBe(3);
    });
  });
});

describe("teams and invites", () => {
  const invite = (team: string, role: string) =>
    t.as(alice, () =>
      t.one<{ code: string }>(
        "insert into team_invites (team_id, role, created_by) values ($1, $2, $3) returning code",
        [team, role, alice],
      ),
    );

  it("lets a viewer read but not write, and an editor write", async () => {
    const team =
      (await t.as(alice, () => t.one<{ id: string }>("select create_team('Studio') as id")))?.id ??
      "";
    await t.as(alice, () => save(team, "plan", { v: 1 }, null));
    const code = (await invite(team, "viewer"))?.code ?? "";
    await t.as(bob, async () => {
      expect(
        (await t.one<{ id: string }>("select accept_invite($1, 'Bob') as id", [code]))?.id,
      ).toBe(team);
      expect(await t.rows("select slug from documents")).toEqual([{ slug: "plan" }]);
      await expect(save(team, "plan", { v: 2 }, 1)).rejects.toThrow("forbidden");
    });
    await t.as(alice, () =>
      t.rows("update team_members set role = 'editor' where user_id = $1", [bob]),
    );
    await t.as(bob, async () => {
      expect((await save(team, "plan", { v: 2 }, 1))?.v).toBe(2);
    });
  });

  it("keeps invites and member management to owners", async () => {
    const team =
      (await t.as(alice, () => t.one<{ id: string }>("select create_team('Studio') as id")))?.id ??
      "";
    const code = (await invite(team, "editor"))?.code ?? "";
    await t.as(bob, async () => {
      await t.one("select accept_invite($1)", [code]);
      expect(await t.rows("select * from team_invites")).toEqual([]);
      await expect(
        t.rows("insert into team_invites (team_id, role, created_by) values ($1, 'editor', $2)", [
          team,
          bob,
        ]),
      ).rejects.toThrow();
      const promoted = await t.rows(
        "update team_members set role = 'owner' where team_id = $1 and user_id = $2 returning *",
        [team, bob],
      );
      expect(promoted).toEqual([]);
    });
  });

  it("rejects expired or used-up invites", async () => {
    const team =
      (await t.as(alice, () => t.one<{ id: string }>("select create_team('Studio') as id")))?.id ??
      "";
    const code = (await invite(team, "viewer"))?.code ?? "";
    await t.db.query(
      "update team_invites set expires_at = now() - interval '1 day' where code = $1",
      [code],
    );
    await t.as(bob, () =>
      expect(t.one("select accept_invite($1)", [code])).rejects.toThrow("invalid_invite"),
    );
  });

  it("lets members leave but keeps the last owner", async () => {
    const team =
      (await t.as(alice, () => t.one<{ id: string }>("select create_team('Studio') as id")))?.id ??
      "";
    const code = (await invite(team, "editor"))?.code ?? "";
    await t.as(bob, async () => {
      await t.one("select accept_invite($1)", [code]);
      await t.rows("delete from team_members where team_id = $1 and user_id = $2", [team, bob]);
      expect(await t.rows("select * from teams where id = $1", [team])).toEqual([]);
    });
    await t.as(alice, () =>
      expect(
        t.rows("delete from team_members where team_id = $1 and user_id = $2", [team, alice]),
      ).rejects.toThrow("last_owner"),
    );
  });

  it("does not let anyone delete a personal team", async () => {
    await t.as(alice, async () => {
      expect(await t.rows("delete from teams where id = $1 returning id", [aliceTeam])).toEqual([]);
    });
  });
});

describe("keepalive", () => {
  it("answers anyone, even signed out, without showing any document", async () => {
    await t.db.exec("set role anon");
    try {
      expect((await t.one<{ k: boolean }>("select keepalive() as k"))?.k).toBe(false);
      await expect(t.rows("select * from documents")).rejects.toThrow("permission denied");
    } finally {
      await t.db.exec("reset role");
    }
    await t.as(alice, () => save(aliceTeam, "p", { a: 1 }, null));
    expect((await t.one<{ k: boolean }>("select keepalive() as k"))?.k).toBe(true);
  });
});

describe("member list", () => {
  it("shows names to members only, preferring the name given when joining", async () => {
    const carol = await t.signUp("carol@example.com", { user_name: "carol-gh" });
    const team =
      (await t.as(alice, () => t.one<{ id: string }>("select create_team('Studio') as id")))?.id ??
      "";
    const code =
      (
        await t.as(alice, () =>
          t.one<{ code: string }>(
            "insert into team_invites (team_id, role, created_by) values ($1, 'editor', $2) returning code",
            [team, alice],
          ),
        )
      )?.code ?? "";
    await t.as(bob, () => t.one("select accept_invite($1, 'Bobby')", [code]));
    await t.as(carol, () => t.one("select accept_invite($1)", [code]));

    const list = await t.as(bob, () =>
      t.rows<{ role: string; display_name: string | null }>(
        "select role, display_name from team_members_of($1)",
        [team],
      ),
    );
    expect(list.map((m) => [m.role, m.display_name])).toEqual([
      ["owner", null],
      ["editor", "Bobby"],
      ["editor", "carol-gh"],
    ]);
    // Not a member: nothing, and no error that would confirm the team exists.
    const dave = await t.signUp("dave@example.com");
    expect(await t.as(dave, () => t.rows("select * from team_members_of($1)", [team]))).toEqual([]);
  });
});
