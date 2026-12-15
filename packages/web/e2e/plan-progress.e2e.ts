import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

test("compares the plan with finished phases and real spending", async ({ page }) => {
  // A fixed "today" inside the plan, so statuses and the current month are stable.
  await page.clock.setFixedTime(new Date("2027-03-15T10:00:00"));
  await openApp(page);
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByLabel("출시까지 (개월)").fill("12");
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByRole("button", { name: "초안 만들기" }).click();

  await page.getByRole("button", { name: "진행 상황" }).click();
  await expect(page.getByText("실제로 끝난 단계의 날짜")).toBeVisible();

  // The first phase finished a week after its planned end.
  const phases = page.getByRole("region", { name: "단계별 진행" });
  const first = phases.getByRole("row").nth(1);
  const plannedEnd = (await first.getByRole("cell").nth(1).textContent()) ?? "";
  expect(plannedEnd).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await first
    .getByRole("textbox")
    .or(first.locator('input[type="date"]'))
    .fill(addDays(plannedEnd, 7));
  await expect(first).toContainText("7일 늦음");
  await expect(first).toContainText("완료");
  const launch = page.getByText("예상 출시").locator("..");
  await expect(launch).toContainText("7일 늦음");

  // January cost 1,000,000 more than planned.
  const spending = page.getByRole("region", { name: "달별 실제 지출" });
  const jan = spending.getByRole("row").nth(1);
  const planned = Number(
    ((await jan.getByRole("cell").nth(1).textContent()) ?? "").replace(/\D/g, ""),
  );
  await spending
    .getByLabel(/2027.*1.*실제 지출/)
    .first()
    .fill(String(planned + 1_000_000));
  await expect(jan).toContainText("+");
  await expect(jan).toContainText("1,000,000");
  await expect(page.getByText("지금까지 쓴 돈").locator("..")).toContainText("1개월 기록");
  // March is "today".
  await expect(spending.getByRole("row").nth(3)).toContainText("오늘");

  // Saved with the plan.
  await page.waitForTimeout(800); // the autosave pause
  await page.reload();
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByRole("button", { name: "진행 상황" }).click();
  await expect(
    page.getByRole("region", { name: "단계별 진행" }).getByRole("row").nth(1),
  ).toContainText("7일 늦음");
});
