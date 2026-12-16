import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

test("alerts and the week's summary for a plan whose progress is recorded", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-04-10T10:00:00"));
  await openApp(page);
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByLabel("출시까지 (개월)").fill("12");
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByRole("button", { name: "초안 만들기" }).click();
  await page.getByRole("button", { name: "+ 고정비" }).click();
  await page.getByLabel("새 항목 월 비용").fill("8000000");
  // Nothing recorded yet: no alerts at all.
  await expect(page.getByRole("button", { name: /알림/ })).toHaveCount(0);

  await page.getByRole("button", { name: "진행 상황" }).click();
  const phases = page.getByRole("region", { name: "단계별 진행" });
  const first = phases.getByRole("row").nth(1);
  const plannedEnd = (await first.getByRole("cell").nth(1).textContent()) ?? "";
  await first.getByLabel(/실제 완료일/).fill(addDays(plannedEnd, 9));
  const spending = page.getByRole("region", { name: "달별 실제 지출" });
  await spending.getByRole("row").nth(1).getByRole("textbox").fill("9000000");
  await spending.getByRole("row").nth(2).getByRole("textbox").fill("9500000");

  // The week at a glance, with this plan's alerts.
  const week = page.getByRole("region", { name: "이번 주" });
  await expect(week).toContainText("04.05 – 04.11");
  await expect(week).toContainText("지금 단계");
  await expect(week).toContainText("2027.03 실제 지출을 아직 적지 않았어요");

  // The header counts them; the list says what and where.
  const bell = page.getByRole("button", { name: /^알림 \(읽지 않음 [1-9]/ });
  await expect(bell).toBeVisible();
  await bell.click();
  const list = page.getByRole("region", { name: "알림" });
  await expect(list).toContainText("계획보다");
  await expect(list).toContainText("출시 예상일이");
  await expect(list).toContainText("실제 지출을 아직 적지 않았어요");

  // Read: the count goes; it stays read after a reload.
  await list.getByRole("button", { name: "모두 읽음" }).click();
  await expect(page.getByRole("button", { name: "알림 (읽지 않음 0)" })).toBeVisible();
  await page.waitForTimeout(800); // the autosave pause
  await page.reload();
  await expect(page.getByRole("button", { name: "알림 (읽지 않음 0)" })).toBeVisible();

  // Entering March's spending clears that reminder; "Show" opens the plan's progress.
  await page.getByRole("button", { name: "조직도", exact: true }).click();
  await page.getByRole("button", { name: /^알림/ }).click();
  await page
    .getByRole("region", { name: "알림" })
    .getByRole("button", { name: "보기" })
    .first()
    .click();
  await expect(page.getByRole("region", { name: "이번 주" })).toBeVisible();
  await page
    .getByRole("region", { name: "달별 실제 지출" })
    .getByRole("row")
    .nth(3)
    .getByRole("textbox")
    .fill("8000000");
  await expect(page.getByRole("region", { name: "이번 주" })).not.toContainText(
    "2027.03 실제 지출",
  );
});
