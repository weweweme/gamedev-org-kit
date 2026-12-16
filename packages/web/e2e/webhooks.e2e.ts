import { expect, test } from "@playwright/test";
import { accountPanel, draftPlan, fakeCloud, signIn } from "./fakeCloud";
import { openApp } from "./helpers";

test("owners send the team's plan summary to Slack or Discord", async ({ page }) => {
  test.setTimeout(90_000);
  const cloud = fakeCloud();
  await cloud.install(page, "alice");
  await openApp(page);
  await draftPlan(page);
  // A work item makes the plan tracked, so it goes into summaries.
  await page.getByRole("button", { name: "진행 상황" }).click();
  const work = page.getByRole("region", { name: "단계별 할 일" });
  await work.locator("summary").first().click();
  await work
    .getByLabel(/새 할 일$/)
    .first()
    .fill("콘셉트 정리");
  await work
    .getByLabel(/새 할 일$/)
    .first()
    .press("Enter");
  await signIn(page);

  // Syncing uploads the plan's digest: phase names and dates, no money.
  const teamDigests = () => [...cloud.digests.values()].flatMap((m) => [...m.values()]);
  await expect.poll(() => teamDigests().length, { timeout: 10_000 }).toBe(1);
  const digest = JSON.stringify(teamDigests()[0]);
  expect(digest).toContain('"total":1');
  expect(digest).not.toMatch(/amount|salary|people/);

  const account = await accountPanel(page);
  await account.getByRole("button", { name: "Slack·Discord 알림" }).click();
  const dialog = page.getByRole("dialog", { name: /Slack·Discord 알림/ });
  await expect(dialog.getByText("아직 없어요.")).toBeVisible();
  const address = dialog.getByLabel("웹후크 주소");
  await address.fill("https://example.com/hook");
  await expect(dialog.getByText(/웹후크 주소가 아니에요/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "추가" })).toBeDisabled();
  await address.fill("https://hooks.slack.com/services/T000/B000/secretpart1234");
  await dialog.getByRole("button", { name: "추가" }).click();

  const list = dialog.getByRole("region", { name: "알림 받는 곳" });
  await expect(list).toContainText("Slack");
  // The secret part of the address is hidden.
  await expect(list).toContainText("1234");
  await expect(list).not.toContainText("secretpart");
  const [hook] = [...cloud.webhooks.values()];
  expect(hook?.app_url).toMatch(/^http/);

  await list.getByRole("button", { name: "지금 요약 보내기" }).click();
  await expect(list.getByRole("status")).toHaveText("보냈어요. 채널을 확인해 주세요.");
  expect(cloud.webhookTests).toHaveLength(1);

  await list.getByLabel("주간 요약 (월요일 9시)").uncheck();
  await expect.poll(() => hook?.weekly).toBe(false);
  await list.getByRole("button", { name: "삭제" }).click();
  await expect(dialog.getByText("아직 없어요.")).toBeVisible();
  expect(cloud.webhooks.size).toBe(0);
  await page.keyboard.press("Escape");

  // No longer tracked: its digest goes at the next sync. (Signing in reloaded the page.)
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByRole("button", { name: "진행 상황" }).click();
  await work.locator("summary").first().click();
  await work.getByLabel("콘셉트 정리 삭제").click();
  await expect.poll(() => teamDigests().length, { timeout: 15_000 }).toBe(0);
});
