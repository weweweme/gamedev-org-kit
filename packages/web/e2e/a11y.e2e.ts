import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { fakeCloud, signIn } from "./fakeCloud";
import { chartSelect, openApp, startFromTemplate } from "./helpers";

// Automated accessibility checks (axe, WCAG 2.1 A/AA) on each screen and the main dialogs.
// They catch what a machine can: names, labels, contrast, roles. Keyboard flow is tested below.

async function scan(page: Page, include?: string) {
  let builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]);
  // React Flow's canvas draws the chart with its own controls; its nodes are checked as buttons
  // elsewhere, and the minimap is decoration.
  builder = builder.exclude(".react-flow__minimap");
  if (include) builder = builder.include(include);
  const { violations } = await builder.analyze();
  return violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.map(
      (n) => `${n.target.join(" ")} :: ${n.html.slice(0, 120)} :: ${n.any[0]?.message ?? ""}`,
    ),
  }));
}

test("org chart", async ({ page }) => {
  await openApp(page);
  expect(await scan(page)).toEqual([]);
});

for (const tab of ["역할 라이브러리", "개발 프로세스", "계획"]) {
  test(`${tab} tab`, async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: tab, exact: true }).click();
    await page.waitForTimeout(500);
    expect(await scan(page)).toEqual([]);
  });
}

test("plan with a draft and progress", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByLabel("출시까지 (개월)").fill("12");
  await page.getByRole("button", { name: "초안 만들기" }).click();
  expect(await scan(page)).toEqual([]);
  await page.getByRole("button", { name: "진행 상황" }).click();
  expect(await scan(page)).toEqual([]);
  await page.getByRole("button", { name: "만약에", exact: true }).click();
  expect(await scan(page)).toEqual([]);
});

test("sync panel", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: /^동기화/ }).click();
  expect(await scan(page)).toEqual([]);
});

test("first-visit tour", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("region", { name: /둘러보기/ })).toBeVisible();
  expect(await scan(page)).toEqual([]);
});

async function editing(page: Page) {
  await openApp(page);
  await chartSelect(page).selectOption("indie");
  await startFromTemplate(page);
}

test("contribution dialog and the phone layout", async ({ page }) => {
  await editing(page);
  await page.getByRole("button", { name: "기여용 내보내기" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await page.keyboard.press("Escape");

  await page.setViewportSize({ width: 390, height: 760 });
  expect(await scan(page)).toEqual([]);
});

test("dialogs keep the keyboard inside and give focus back", async ({ page }) => {
  await editing(page);
  const opener = page.getByRole("button", { name: "기여용 내보내기" });
  await opener.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "저장소에 기여하기" });
  await expect(dialog).toBeFocused();
  // Tab goes round inside the dialog.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Shift+Tab");
  expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("editing an org chart", async ({ page }) => {
  await editing(page);
  expect(await scan(page)).toEqual([]);
});

test("signed in: account panel, Slack·Discord and server check", async ({ page }) => {
  const cloud = fakeCloud();
  await cloud.install(page, "alice");
  await openApp(page);
  const panel = await signIn(page);
  expect(await scan(page)).toEqual([]);
  await panel.getByRole("button", { name: "Slack·Discord 알림" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await scan(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await panel.getByRole("button", { name: "서버 점검" }).click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText("마쳤어요");
  expect(await scan(page)).toEqual([]);
});
