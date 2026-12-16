import { type Browser, expect, type Page, test } from "@playwright/test";
import { accountPanel, draftPlan, fakeCloud, signIn, USERS } from "./fakeCloud";
import { openApp } from "./helpers";

const planName = (page: Page) => page.getByLabel("계획 이름");
const nameOf = (row: { content: unknown }) => (row.content as { name: { ko: string } }).name.ko;

/** Alice with a plan of her own and a team "스튜디오"; Bob in the team as an editor. */
async function setUp(page: Page, browser: Browser) {
  const cloud = fakeCloud();
  await cloud.install(page, "alice");
  await openApp(page);
  await draftPlan(page);
  await planName(page).fill("내 개인 계획");
  const account = await signIn(page);
  await account.getByRole("button", { name: "+ 새 팀" }).click();
  await account.getByLabel("팀 이름").fill("스튜디오");
  await account.getByRole("button", { name: "만들기" }).click();
  await expect(page.getByRole("button", { name: /동기화.*스튜디오/ })).toBeVisible();
  const team = cloud.teamNamed("스튜디오");
  if (!team) throw new Error("no team");
  team.members.set(USERS.bob, "editor");

  const bobContext = await browser.newContext();
  const bob = await bobContext.newPage();
  await cloud.install(bob, "bob");
  await openApp(bob);
  const bobAccount = await signIn(bob);
  await bobAccount.getByLabel("작업 공간").selectOption({ label: "스튜디오 · 편집자" });
  await expect(bob.getByRole("button", { name: /동기화.*스튜디오/ })).toBeVisible();
  return { cloud, team, bob, close: () => bobContext.close() };
}

test.describe("team polish", () => {
  test.setTimeout(90_000);

  test("copies a document from the own workspace into the team", async ({ page, browser }) => {
    const { team, bob, close } = await setUp(page, browser);
    const account = await accountPanel(page);
    await account.getByRole("button", { name: "내 공간에서 가져오기" }).click();
    const dialog = page.getByRole("dialog", { name: /내 공간 문서를 스튜디오로/ });
    await dialog.getByRole("checkbox", { name: /내 개인 계획/ }).check();
    await dialog.getByRole("button", { name: "1개 가져오기" }).click();
    await expect(dialog.getByRole("status")).toContainText("1개를 가져왔어요");
    await expect
      .poll(() => [...team.docs.values()].map(nameOf), { timeout: 10_000 })
      .toContain("내 개인 계획");

    // Bob gets it live, without syncing by hand.
    await bob.getByRole("button", { name: "계획", exact: true }).click();
    await expect(planName(bob)).toHaveValue("내 개인 계획", { timeout: 10_000 });
    await close();
  });

  test("shows who else is here and brings in their edits live", async ({ page, browser }) => {
    const { bob, close } = await setUp(page, browser);
    const here = page.getByRole("list", { name: "지금 함께 보는 사람" });
    await expect(here).toContainText("bob");
    await bob.getByRole("button", { name: "계획", exact: true }).click();
    await expect(here).toContainText("bob · 계획");

    await draftPlan(page);
    await planName(page).fill("팀 계획");
    await expect(planName(bob)).toHaveValue("팀 계획", { timeout: 10_000 });
    await planName(bob).fill("팀 계획 (밥)");
    await expect(planName(page)).toHaveValue("팀 계획 (밥)", { timeout: 15_000 });

    // Bob signs out: he leaves the team's channel and disappears from Alice's header.
    const bobAccount = await accountPanel(bob);
    await bobAccount.getByRole("button", { name: "로그아웃" }).click();
    await expect(here).toHaveCount(0, { timeout: 10_000 });
    await close();
  });

  test("lists the team's changes and restores an earlier version", async ({ page, browser }) => {
    const { cloud, team, bob, close } = await setUp(page, browser);
    await draftPlan(page);
    await planName(page).fill("첫 이름");
    await expect
      .poll(() => [...team.docs.values()].map(nameOf), { timeout: 10_000 })
      .toContain("첫 이름");
    await bob.getByRole("button", { name: "계획", exact: true }).click();
    await expect(planName(bob)).toHaveValue("첫 이름", { timeout: 10_000 });
    await planName(bob).fill("밥이 바꾼 이름");
    await expect(planName(page)).toHaveValue("밥이 바꾼 이름", { timeout: 15_000 });
    expect(cloud.history.filter((h) => h.team_id === team.id)).toHaveLength(2);

    const account = await accountPanel(page);
    await account.getByRole("button", { name: "변경 기록" }).click();
    const dialog = page.getByRole("dialog", { name: "스튜디오 변경 기록" });
    const rows = dialog.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText("밥이 바꾼 이름");
    await expect(rows.first()).toContainText("bob");
    await expect(rows.first()).toContainText("지금 버전");
    await expect(rows.nth(1)).toContainText("나");
    await rows
      .nth(1)
      .getByRole("button", { name: /첫 이름을 v\d+으로 되돌리기/ })
      .click();
    await expect(dialog.getByRole("status")).toContainText("되돌렸어요");
    await dialog.getByRole("button", { name: "닫기" }).click();
    await expect(planName(page)).toHaveValue("첫 이름");
    // It goes to the team like any edit, and Bob sees it.
    await expect(planName(bob)).toHaveValue("첫 이름", { timeout: 15_000 });
    await close();
  });
});
