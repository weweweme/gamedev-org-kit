import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { freshDb } from "./db";

// core planDigest of the solo tycoon example (packages/schema/examples): planning finished Feb 7,
// a week late; vertical slice Feb 1 – May 31 with 3 work items, 1 done; production from June.
const digest = JSON.parse(
  readFileSync(join(import.meta.dirname, "fixtures", "digest.solo-tycoon.json"), "utf8"),
);

const SLACK = "https://hooks.slack.com/services/T000/B000/xyz";
const DISCORD = "https://discord.com/api/webhooks/123/abc_DEF";

let t: Awaited<ReturnType<typeof freshDb>>;
let alice: string;
let bob: string;
let team: string;

beforeEach(async () => {
  t = await freshDb();
  // pg_net is not here: record what would be posted instead.
  await t.db.exec(`
    create table posts (id bigserial primary key, kind text, url text, message text);
    create or replace function public.post_webhook(kind text, url text, message text)
    returns bigint language sql security definer set search_path = public as $$
      insert into posts (kind, url, message) values (kind, url, message) returning id;
    $$;
  `);
  alice = await t.signUp("alice@example.com");
  bob = await t.signUp("bob@example.com");
  team =
    (await t.one<{ id: string }>("select id from teams where created_by = $1", [alice]))?.id ?? "";
  await t.as(alice, async () => {
    await t.rows("select save_document($1, 'plan', 'solo', $2, null)", [team, { id: "solo" }]);
    await t.rows("insert into plan_digests (team_id, slug, digest) values ($1, 'solo', $2)", [
      team,
      digest,
    ]);
  });
});

const addWebhook = (kind: string, url: string, extra: Record<string, unknown> = {}) =>
  t.as(alice, () =>
    t.one<{ id: string }>(
      `insert into team_webhooks (team_id, kind, url, lang, app_url, created_by)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [team, kind, url, extra.lang ?? "ko", "https://example.github.io/kit/", alice],
    ),
  );
const posts = () => t.rows<{ kind: string; url: string; message: string }>("select * from posts");
const run = (at: string) =>
  t.one<{ n: number }>("select send_due_webhooks($1::timestamptz) as n", [at]);

describe("digest_phases", () => {
  it("gives each phase its status on a day, holding later phases while one runs over", async () => {
    const status = (today: string) =>
      t.rows<{ id: string; status: string }>("select id, status from digest_phases($1, $2::date)", [
        digest,
        today,
      ]);
    expect(await status("2027-03-15")).toEqual([
      { id: "milestone-planning", status: "done" },
      { id: "vertical-slice", status: "in-progress" },
      { id: "production-milestone", status: "upcoming" },
      { id: "launch-prep", status: "upcoming" },
      { id: "live-update", status: "no-time" },
    ]);
    // July: the slice is late, so production has not started, whatever its dates say.
    expect((await status("2027-07-10")).slice(1, 3)).toEqual([
      { id: "vertical-slice", status: "overdue" },
      { id: "production-milestone", status: "upcoming" },
    ]);
  });
});

describe("webhooks", () => {
  it("are for a team's owners only, and only take Slack or Discord addresses", async () => {
    const hook = await addWebhook("slack", SLACK);
    await t.as(bob, async () => {
      expect(await t.rows("select * from team_webhooks")).toEqual([]);
      await expect(
        t.rows(
          "insert into team_webhooks (team_id, kind, url, created_by) values ($1, 'slack', $2, $3)",
          [team, SLACK, bob],
        ),
      ).rejects.toThrow();
      await expect(t.rows("select send_test_webhook($1)", [hook?.id])).rejects.toThrow("forbidden");
      await expect(t.rows("select send_due_webhooks()")).rejects.toThrow("permission denied");
      await expect(t.rows("select * from plan_digests")).resolves.toEqual([]);
    });
    await expect(addWebhook("slack", "https://evil.example.com/hook")).rejects.toThrow();
    await expect(addWebhook("discord", SLACK)).rejects.toThrow();
    expect(await addWebhook("discord", DISCORD)).toBeTruthy();
  });

  it("send the weekly summary on Monday at 9 in the webhook's time zone", async () => {
    await addWebhook("slack", SLACK);
    // Sunday 2027-07-11 23:05 UTC is Monday 08:05 in Seoul: not yet.
    expect((await run("2027-07-11T23:05:00Z"))?.n).toBe(0);
    // Monday 09:05 in Seoul.
    expect((await run("2027-07-12T00:05:00Z"))?.n).toBe(1);
    const [post] = await posts();
    expect(post?.url).toBe(SLACK);
    expect(post?.message).toBe(
      [
        "*주간 요약* 07.12 – 07.18",
        "",
        "*1인 타이쿤 (스팀, 18개월)*",
        "• 지금: 버티컬 슬라이스 — 계획 종료일에서 42일 지남 · 할 일 1/3",
        "• 다음 마감: 프로덕션 마일스톤 (2028-03-31)",
        "• ⚠ 버티컬 슬라이스: 계획 종료일이 42일 지났어요. 남은 할 일이 2개예요.",
        "",
        "열기: https://example.github.io/kit/",
      ].join("\n"),
    );
    // Once a week: the next hour sends nothing, and the alerts it held count as sent.
    expect((await run("2027-07-12T01:05:00Z"))?.n).toBe(0);
    expect((await run("2027-07-13T00:05:00Z"))?.n).toBe(0);
  });

  it("send each new alert once, on the morning it appears", async () => {
    await addWebhook("discord", DISCORD, { lang: "en" });
    // Tuesday May 25 in Seoul: the slice ends in 6 days.
    expect((await run("2027-05-25T00:05:00Z"))?.n).toBe(1);
    expect((await posts())[0]?.message).toBe(
      [
        "**1인 타이쿤 (스팀, 18개월)**",
        "• ⚠ Vertical slice: ends in 6 days. 2 work items left.",
      ].join("\n"),
    );
    // The next morning: nothing new.
    expect((await run("2027-05-26T00:05:00Z"))?.n).toBe(0);
    // June 1 (Tuesday): now it is late — a new alert.
    expect((await run("2027-06-01T00:05:00Z"))?.n).toBe(1);
    expect((await posts())[1]?.message).toContain("1 day past the planned end.");
  });

  it("tell when work items run past their own due date, again only when more do", async () => {
    const withDue = (due: string[]) => {
      const copy = structuredClone(digest);
      copy.phases[1].tasks.due = due;
      return copy;
    };
    await t.as(alice, () =>
      t.rows("update plan_digests set digest = $1 where slug = 'solo'", [withDue(["2027-03-01"])]),
    );
    await addWebhook("slack", SLACK);
    // Tuesday March 2, 9:05 in Seoul.
    expect((await run("2027-03-02T00:05:00Z"))?.n).toBe(1);
    expect((await posts())[0]?.message).toBe(
      ["*1인 타이쿤 (스팀, 18개월)*", "• ⚠ 버티컬 슬라이스: 기한이 지난 할 일이 1개 있어요."].join(
        "\n",
      ),
    );
    expect((await run("2027-03-03T00:05:00Z"))?.n).toBe(0);
    await t.as(alice, () =>
      t.rows("update plan_digests set digest = $1 where slug = 'solo'", [
        withDue(["2027-03-01", "2027-03-03"]),
      ]),
    );
    expect((await run("2027-03-04T00:05:00Z"))?.n).toBe(1);
    expect((await posts())[1]?.message).toContain("기한이 지난 할 일이 2개 있어요.");
  });

  it("leave out deleted plans, and say so when nothing is tracked", async () => {
    const hook = await addWebhook("slack", SLACK);
    await t.as(alice, () => t.rows("select delete_document($1, 'plan', 'solo', 1)", [team]));
    await t.as(alice, () => t.rows("select send_test_webhook($1)", [hook?.id]));
    expect((await posts())[0]?.message).toContain("진행을 추적 중인 계획이 아직 없어요");
  });
});
