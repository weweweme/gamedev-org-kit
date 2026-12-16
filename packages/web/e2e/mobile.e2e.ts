import { expect, type Page, test } from "@playwright/test";
import { openApp } from "./helpers";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

/** Nothing on the page runs past the right edge of a phone screen. */
async function fitsWidth(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("every tab fits a phone screen, with the tabs on one row", async ({ page }) => {
  await openApp(page);
  const tabs = ["조직도", "역할 라이브러리", "개발 프로세스", "계획"];
  const tops = await Promise.all(
    tabs.map(
      async (name) =>
        (await page.getByRole("button", { name, exact: true }).first().boundingBox())?.y,
    ),
  );
  expect(new Set(tops).size).toBe(1);
  await expect(page.getByRole("button", { name: "동기화" })).toBeInViewport();
  await fitsWidth(page);

  for (const name of tabs.slice(1)) {
    await page.getByRole("button", { name, exact: true }).first().click();
    await fitsWidth(page);
  }

  // A plan: inputs and results scroll as one page.
  await page.getByLabel("출시까지 (개월)").fill("12");
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByLabel("출시까지 (개월)").click();
  await page.getByRole("button", { name: "초안 만들기" }).click();
  await fitsWidth(page);
  // Less used plan buttons fold behind "More".
  await expect(page.getByRole("button", { name: "파일 열기" })).toBeHidden();
  await page.getByRole("button", { name: "더 보기" }).click();
  await expect(page.getByRole("button", { name: "파일 열기" })).toBeVisible();
  await fitsWidth(page);
  await page.getByRole("button", { name: "접기" }).click();
  const results = page.getByRole("button", { name: "진행 상황" });
  await results.scrollIntoViewIfNeeded();
  await expect(results).toBeInViewport();
  await results.click();
  await fitsWidth(page);

  // The sync panel opens inside the screen.
  await page.getByRole("button", { name: "동기화" }).click();
  const panel = page.getByRole("region", { name: "동기화", exact: true });
  const box = await panel.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true);
});
