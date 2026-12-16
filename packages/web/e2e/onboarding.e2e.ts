import { expect, test } from "@playwright/test";

test("a first visit gets a short tour that walks the tabs and opens an example", async ({
  page,
}) => {
  await page.goto("/");
  const tour = page.getByRole("region", { name: "둘러보기" });
  await expect(tour).toContainText("게임 개발 팀 계획을 한곳에서");

  await tour.getByRole("button", { name: "둘러보기" }).click();
  await expect(tour).toContainText("1. 조직도");
  await expect(page.getByRole("button", { name: "조직도", exact: true })).toHaveClass(
    /bg-slate-900/,
  );
  await tour.getByRole("button", { name: "다음" }).click();
  await expect(tour).toContainText("2. 개발 방식");
  await expect(page.getByRole("combobox", { name: "적용할 조직도" })).toBeVisible();
  await tour.getByRole("button", { name: "다음" }).click();
  await expect(tour).toContainText("3. 계획");
  await expect(page.getByRole("button", { name: "초안 만들기" })).toBeVisible();
  await tour.getByRole("button", { name: "이전" }).click();
  await expect(tour).toContainText("2. 개발 방식");
  await tour.getByRole("button", { name: "다음" }).click();
  await tour.getByRole("button", { name: "다음" }).click();
  await expect(tour).toContainText("4. 저장과 공유");

  // The example opens as the user's own plan, with costs and progress filled in.
  await tour.getByRole("button", { name: "예시 계획 열기" }).click();
  await expect(tour).toHaveCount(0);
  await expect(page.getByLabel("계획 이름")).toHaveValue("1인 타이쿤 (스팀, 18개월)");
  await page.getByRole("button", { name: "진행 상황" }).click();
  await expect(page.getByRole("region", { name: "단계별 진행" })).toContainText("완료");

  // Seen once: not again on the next visit, but "?" opens it.
  await page.waitForTimeout(800); // the autosave pause
  await page.reload();
  await expect(page.getByRole("button", { name: "계획", exact: true })).toBeVisible();
  await expect(tour).toHaveCount(0);
  await page.getByRole("button", { name: "둘러보기" }).click();
  await expect(tour).toContainText("게임 개발 팀 계획을 한곳에서");
  await tour.getByRole("button", { name: "닫기" }).click();
  await expect(tour).toHaveCount(0);
});

test("the tour stays out of the way of links that open something else", async ({ page }) => {
  await page.goto("/?invite=abc");
  await expect(page.getByRole("button", { name: "계획", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "둘러보기" })).toHaveCount(0);
});
