/**
 * Makes the README's pictures from the app as it is (docs/images). Skipped in normal runs:
 *   pnpm --filter @gamedev-org-kit/web readme:images
 * Screens use the example plan from the tour, so nothing personal is shown.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";

test.skip(!process.env.README_IMAGES, "only when making README pictures");
test.describe.configure({ mode: "serial" });

const root = join(import.meta.dirname, "..", "..", "..");
const images = join(root, "docs", "images");
const frames = join(root, "docs", "images", ".frames");
mkdirSync(frames, { recursive: true });

async function withExample(page: Page) {
  // A fixed day in the example's vertical slice, so the progress screens read the same each time.
  await page.clock.setFixedTime(new Date("2027-03-15T10:00:00"));
  await page.goto("./");
  await page
    .getByRole("region", { name: "둘러보기" })
    .getByRole("button", { name: "예시 계획 열기" })
    .click();
  // Close the tour card so it does not cover the screens.
  await expect(page.getByRole("region", { name: "둘러보기" })).toHaveCount(0);
}

const tab = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(images, `${name}.png`), animations: "disabled" });

test.use({ viewport: { width: 1280, height: 800 } });

test("screens", async ({ page }) => {
  await withExample(page);

  await tab(page, "조직도");
  await page.waitForTimeout(1200);
  await shot(page, "org-chart");

  await tab(page, "역할 라이브러리");
  await page
    .getByRole("button", { name: /시스템 기획자/ })
    .first()
    .click();
  await page.waitForTimeout(400);
  await shot(page, "role-library");
  // Close the role panel so it does not follow onto the other tabs.
  await page.getByRole("button", { name: "닫기", exact: true }).last().click();

  await tab(page, "개발 프로세스");
  await page.getByLabel("적용할 조직도").selectOption({ label: "일반적인 중형 개발사" });
  await page.waitForTimeout(600);
  await shot(page, "process");

  await tab(page, "계획");
  await expect(page.locator("#plan-results")).toBeVisible();
  await page.getByRole("button", { name: "계획", exact: true }).nth(1).click();
  await page.waitForTimeout(400);
  await shot(page, "plan");

  await page.getByRole("button", { name: "진행 상황", exact: true }).click();
  await page.waitForTimeout(400);
  await shot(page, "progress");

  await page.getByRole("button", { name: "만약에", exact: true }).click();
  await page.getByLabel("단계 기간").fill("0.8");
  await page.getByLabel("인건비").fill("1.3");
  await page.getByLabel("첫 달에 자금 더하기").fill("30000000");
  await page.waitForTimeout(400);
  await shot(page, "what-if");
});

test("phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await withExample(page);
  await page.locator("#plan-results").scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await shot(page, "phone");
});

test("demo frames", async ({ page }) => {
  let n = 0;
  const frame = async (repeat = 1) => {
    const buffer = await page.screenshot({ type: "jpeg", quality: 85 });
    for (let i = 0; i < repeat; i++) {
      const { writeFileSync } = await import("node:fs");
      writeFileSync(join(frames, `${String(n++).padStart(4, "0")}.jpg`), buffer);
    }
  };
  await page.clock.setFixedTime(new Date("2027-03-15T10:00:00"));
  await page.goto("./");
  await page.waitForTimeout(800);
  await frame(12);
  await page
    .getByRole("region", { name: "둘러보기" })
    .getByRole("button", { name: "예시 계획 열기" })
    .click();
  await expect(page.getByRole("region", { name: "둘러보기" })).toHaveCount(0);
  await page.waitForTimeout(500);
  await frame(12);
  await page.getByRole("button", { name: "진행 상황", exact: true }).click();
  await page.waitForTimeout(400);
  await frame(12);
  await page.getByRole("button", { name: "만약에", exact: true }).click();
  await page.waitForTimeout(300);
  await frame(6);
  for (const v of [1.1, 1.2, 1.3, 1.4, 1.5]) {
    await page.getByLabel("인건비").fill(String(v));
    await frame(3);
  }
  for (const v of [0.95, 0.9, 0.85, 0.8, 0.75]) {
    await page.getByLabel("단계 기간").fill(String(v));
    await frame(3);
  }
  await page.getByLabel("첫 달에 자금 더하기").fill("50000000");
  await frame(16);
  await tab(page, "조직도");
  await page.waitForTimeout(1200);
  await frame(14);
});
