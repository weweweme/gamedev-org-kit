import { expect, test } from "@playwright/test";
import { accountPanel, draftPlan, fakeCloud, signIn } from "./fakeCloud";
import { openApp } from "./helpers";

test("a live link shows the latest plan to anyone, without costs, until it is removed", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const cloud = fakeCloud();
  await cloud.install(page, "alice");
  await openApp(page);
  await draftPlan(page);
  await page.getByLabel("계획 이름").fill("투자자용 계획");
  await page.getByRole("button", { name: "+ 고정비" }).click();
  await page.getByLabel("새 항목 월 비용").fill("8000000");
  await signIn(page);
  await expect
    .poll(() => [...cloud.docs.values()].some((row) => row.kind === "plan"), { timeout: 10_000 })
    .toBe(true);

  const account = await accountPanel(page);
  await account.getByRole("button", { name: "공유 링크" }).click();
  const dialog = page.getByRole("dialog", { name: /공유 링크/ });
  await dialog.getByRole("combobox").selectOption({ label: "계획 · 투자자용 계획" });
  await expect(dialog.getByLabel("비용 포함", { exact: false })).not.toBeChecked();
  await dialog.getByRole("button", { name: "링크 만들기" }).click();
  const link = await dialog.getByLabel("공유 링크 주소").inputValue();
  expect(link).toContain("?live=");
  await expect(dialog.getByRole("listitem")).toContainText("투자자용 계획");

  // Someone without an account opens it.
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await cloud.install(guest, "bob");
  await guest.goto(link);
  await expect(guest.getByRole("status").filter({ hasText: "읽기 전용 공유 보기" })).toContainText(
    "저장된 최신 내용",
  );
  await expect(guest.getByLabel("계획 이름")).toHaveValue("투자자용 계획");
  await expect(guest.getByLabel("새 항목 월 비용")).toHaveCount(0);
  // Shared without costs: the schedule only, no money that would read as zero.
  await expect(guest.getByText("이 계획은 비용 없이 공유됐어요")).toBeVisible();
  await expect(guest.getByRole("heading", { name: "단계별 일정" })).toBeVisible();
  await expect(guest.getByText("총 지출")).toHaveCount(0);
  await expect(guest.getByRole("heading", { name: "인건비" })).toHaveCount(0);
  await guest.getByRole("button", { name: "진행 상황" }).click();
  await expect(guest.getByText("지금까지 쓴 돈")).toHaveCount(0);
  await expect(guest.getByRole("region", { name: "단계별 진행" })).toBeVisible();
  await expect(guest.getByRole("button", { name: "동기화" })).toHaveCount(0);
  // Nothing is kept in the guest's browser.
  const databases = await guest.evaluate(async () =>
    (await indexedDB.databases()).map((db) => db.name),
  );
  expect(databases).not.toContain("gamedev-org-kit");

  // Always the latest save.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByLabel("계획 이름").fill("투자자용 계획 v2");
  await expect
    .poll(
      () =>
        [...cloud.docs.values()].map((row) => (row.content as { name: { ko: string } }).name.ko),
      { timeout: 10_000 },
    )
    .toContain("투자자용 계획 v2");
  await guest.reload();
  await expect(guest.getByLabel("계획 이름")).toHaveValue("투자자용 계획 v2");

  // Removing the link ends it.
  await (await accountPanel(page)).getByRole("button", { name: "공유 링크" }).click();
  await page
    .getByRole("dialog", { name: /공유 링크/ })
    .getByRole("button", { name: "투자자용 계획 v2 링크 끊기" })
    .click();
  await expect.poll(() => cloud.shareLinks.size).toBe(0);
  await guest.reload();
  await expect(guest.getByRole("status").filter({ hasText: "읽기 전용" })).toContainText(
    "링크가 끊겼거나",
  );
  await guestContext.close();
});
