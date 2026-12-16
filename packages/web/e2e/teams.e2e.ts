import { expect, type Page, test } from "@playwright/test";
import { accountPanel, draftPlan, fakeCloud, signIn, USERS } from "./fakeCloud";
import { openApp } from "./helpers";

const planName = (page: Page) => page.getByLabel("계획 이름");

async function waitSynced(page: Page) {
  const account = await accountPanel(page);
  await account.getByRole("button", { name: "지금 동기화" }).click();
  await expect(account.getByRole("status")).toContainText("마지막 동기화");
  await page.keyboard.press("Escape");
  return account;
}

test.describe("teams", () => {
  test.setTimeout(90_000);

  test("creates a team, invites a teammate, and edits together", async ({ page, browser }) => {
    const cloud = fakeCloud();
    await cloud.install(page, "alice");
    await openApp(page);
    await draftPlan(page);
    await planName(page).fill("내 개인 계획");
    let account = await signIn(page);

    // A new team: its own, empty workspace.
    await account.getByRole("button", { name: "+ 새 팀" }).click();
    await account.getByLabel("팀 이름").fill("타이쿤 스튜디오");
    await account.getByRole("button", { name: "만들기" }).click();
    await expect(page.getByRole("button", { name: /동기화.*타이쿤 스튜디오/ })).toBeVisible();
    const team = cloud.teamNamed("타이쿤 스튜디오");
    expect(team).toBeDefined();
    if (!team) return;

    // Work in the team goes to the team, not to the personal space.
    await draftPlan(page);
    await planName(page).fill("팀 계획");
    await expect
      .poll(() => [...team.docs.values()].map((row) => row.kind), { timeout: 10_000 })
      .toContain("plan");
    expect(
      [...cloud.docs.values()].some(
        (row) => (row.content as { name: { ko: string } }).name.ko === "팀 계획",
      ),
    ).toBe(false);

    // Invite Bob as an editor.
    account = await accountPanel(page);
    await account.getByRole("button", { name: "팀 관리" }).click();
    const dialog = page.getByRole("dialog", { name: "타이쿤 스튜디오 팀" });
    await dialog.getByRole("button", { name: "초대 링크 만들기" }).click();
    const link = await dialog.getByLabel("초대 링크").inputValue();
    expect(link).toContain("?invite=");

    // Bob opens the link on his own computer and signs in.
    const bobContext = await browser.newContext();
    const bob = await bobContext.newPage();
    await cloud.install(bob, "bob");
    await bob.goto(link);
    const bobAccount = bob.getByRole("region", { name: "계정으로 동기화" });
    await expect(bobAccount).toContainText("팀 초대 링크로 들어왔어요");
    await expect(bob).not.toHaveURL(/invite=/);
    await bobAccount.getByRole("button", { name: "GitHub로 로그인" }).click();
    await expect(bob.getByRole("button", { name: /동기화.*타이쿤 스튜디오/ })).toBeVisible();
    expect(team.members.get(USERS.bob)).toBe("editor");

    // Bob sees the team's plan and edits it; Alice gets the change.
    await bob.getByRole("button", { name: "계획", exact: true }).click();
    await expect(planName(bob)).toHaveValue("팀 계획");
    await planName(bob).fill("팀 계획 (밥 수정)");
    await expect
      .poll(
        () =>
          [...team.docs.values()].map((row) => (row.content as { name: { ko: string } }).name.ko),
        { timeout: 10_000 },
      )
      .toContain("팀 계획 (밥 수정)");
    await dialog.getByRole("button", { name: "닫기" }).click();
    await waitSynced(page);
    await expect(planName(page)).toHaveValue("팀 계획 (밥 수정)");

    // Alice's own workspace still has her own plan.
    account = await accountPanel(page);
    await account.getByLabel("작업 공간").selectOption({ label: "내 공간" });
    await expect(page.getByRole("button", { name: /타이쿤 스튜디오/ })).toHaveCount(0);
    await page.getByRole("button", { name: "계획", exact: true }).click();
    await expect(planName(page)).toHaveValue("내 개인 계획");
    await bobContext.close();
  });

  test("makes a member a viewer, keeps the last owner, and removes a member", async ({
    page,
    browser,
  }) => {
    const cloud = fakeCloud();
    await cloud.install(page, "alice");
    await openApp(page);
    const account = await signIn(page);
    await account.getByRole("button", { name: "+ 새 팀" }).click();
    await account.getByLabel("팀 이름").fill("스튜디오");
    await account.getByRole("button", { name: "만들기" }).click();
    await draftPlan(page);
    await planName(page).fill("팀 계획");
    const team = cloud.teamNamed("스튜디오");
    if (!team) throw new Error("no team");
    await expect.poll(() => team.docs.size, { timeout: 10_000 }).toBeGreaterThan(0);
    team.members.set(USERS.bob, "editor");

    const open = async () => {
      const panel = await accountPanel(page);
      await panel.getByRole("button", { name: "팀 관리" }).click();
      return page.getByRole("dialog", { name: "스튜디오 팀" });
    };
    let dialog = await open();
    await expect(dialog.getByRole("listitem")).toHaveCount(2);

    // The only owner cannot step down.
    await dialog.getByLabel("alice의 역할").selectOption("editor");
    await expect(dialog.getByRole("alert")).toContainText("소유자가 한 명 이상");
    expect(team.members.get(USERS.alice)).toBe("owner");

    // Bob becomes a viewer: his edits are not kept.
    await dialog.getByLabel("bob의 역할").selectOption("viewer");
    await expect.poll(() => team.members.get(USERS.bob)).toBe("viewer");
    const bobContext = await browser.newContext();
    const bob = await bobContext.newPage();
    await cloud.install(bob, "bob");
    await openApp(bob);
    await signIn(bob);
    const bobAccount = await accountPanel(bob);
    await bobAccount.getByLabel("작업 공간").selectOption({ label: "스튜디오 · 보기" });
    // Switching reloads the app: wait for the team's workspace before opening the panel.
    await expect(bob.getByRole("button", { name: /동기화.*스튜디오/ })).toBeVisible();
    const bobPanel = await accountPanel(bob);
    await expect(bobPanel).toContainText("보기 권한이에요");
    await bob.keyboard.press("Escape");
    await bob.getByRole("button", { name: "계획", exact: true }).click();
    await expect(planName(bob)).toHaveValue("팀 계획");
    await planName(bob).fill("보기 권한으로 고침");
    await waitSynced(bob);
    await expect(planName(bob)).toHaveValue("팀 계획");

    // Alice removes Bob; his next sync takes him back to his own workspace.
    await dialog.getByRole("listitem").filter({ hasText: "bob" }).getByRole("button").click();
    await expect(dialog.getByRole("listitem")).toHaveCount(1);
    const panel = await accountPanel(bob);
    await panel.getByRole("button", { name: "지금 동기화" }).click();
    await expect(bob.getByRole("button", { name: /스튜디오/ })).toHaveCount(0);

    // Alice leaves too: the team has another owner? No — she is the last, so she cannot.
    dialog = page.getByRole("dialog", { name: "스튜디오 팀" });
    await dialog.getByRole("button", { name: "팀 나가기" }).click();
    await dialog.getByRole("button", { name: "나가기", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText("소유자가 한 명 이상");
    await bobContext.close();
  });
});
