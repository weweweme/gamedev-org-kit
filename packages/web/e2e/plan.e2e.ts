import { expect, type Page, test } from "@playwright/test";
import { openApp } from "./helpers";

async function newSoloPlan(page: Page) {
  await openApp(page);
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await expect(page.getByRole("heading", { name: "새 계획" })).toBeVisible();
  await page.getByLabel("계획 이름").fill("1인 타이쿤");
  await page.getByLabel("조직도", { exact: true }).selectOption("solo");
  await page.getByLabel("프로세스", { exact: true }).selectOption("milestone");
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByRole("button", { name: "만들기" }).click();
  for (const [name, months] of [
    ["마일스톤 계획", "1"],
    ["버티컬 슬라이스", "4"],
    ["프로덕션 마일스톤", "10"],
    ["출시 준비", "3"],
  ] as const) {
    await page.getByLabel(`${name} 기간(개월)`).fill(months);
  }
  await page.getByLabel("1인 개발자 월 비용").fill("3000000");
  await page.getByRole("button", { name: "+ 자금" }).click();
  await page.getByLabel("자금 이름").fill("개인 자금");
  await page.getByLabel("개인 자금 금액").fill("40000000");
}

test("plans a solo project: schedule, salary, funding, and runway", async ({ page }) => {
  await newSoloPlan(page);
  await expect(page.getByText("2027.01 – 2028.06")).toBeVisible();
  // 18 months × 3,000,000 = 54,000,000 against 40,000,000: runs out in the 14th month.
  await expect(page.getByText("5,400만 원").first()).toBeVisible();
  await expect(page.getByText("2028.02 소진")).toBeVisible();
  await expect(page.getByRole("img", { name: "월말 남은 자금" })).toBeVisible();
  await expect(page.getByLabel("1인 개발자 월 비용")).toHaveValue("3,000,000");
  await expect(page.getByText("2027.01 합류")).toBeVisible();

  // A grant mid-way keeps the project funded to the end.
  await page.getByRole("button", { name: "+ 자금" }).click();
  await page.getByLabel("자금 이름").nth(1).fill("지원금");
  await page.getByLabel("지원금 금액").fill("30000000");
  await expect(page.getByText("1,600만 원 남음")).toBeVisible();
  await expect(page.getByText("같은 지출이면 5개월 더 버틴다")).toBeVisible();
});

test("adds a fixed-price contract to an optional position", async ({ page }) => {
  await newSoloPlan(page);
  const trailer = page.getByRole("listitem").filter({ hasText: "트레일러 편집 (외주)" });
  await trailer.getByRole("button", { name: "+ 건당 계약" }).click();
  await page.getByLabel("트레일러 편집 (외주) 계약 금액").fill("3000000");
  await expect(page.getByText("외주 300만 원", { exact: false })).toBeVisible();
  const hiring = page.locator("section").filter({ hasText: "합류 일정" });
  await expect(hiring.getByRole("row").filter({ hasText: "트레일러 편집 (외주)" })).toContainText(
    "2028.04",
  );
});

test("keeps plans across reloads", async ({ page }) => {
  await newSoloPlan(page);
  await page.waitForTimeout(700);
  await page.reload();
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await expect(page.getByLabel("계획", { exact: true })).toHaveValue(/my-plan/);
  await expect(page.getByLabel("1인 개발자 월 비용")).toHaveValue("3,000,000");
});
