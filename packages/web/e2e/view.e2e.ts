import { expect, test } from "@playwright/test";
import { chartSelect, expectPng, node, openApp, settle } from "./helpers";

test.beforeEach(async ({ page }) => openApp(page));

test("shows the default template at the simple level, with team totals", async ({ page }) => {
  await expect(chartSelect(page)).toHaveValue("standard");
  await expect(node(page, "기획팀")).toContainText("총 7명");
  await expect(node(page, "시스템 기획자")).toHaveCount(0);
});

test("detailed level shows sub-roles", async ({ page }) => {
  await page.getByRole("button", { name: "세부", exact: true }).click();
  await settle(page);
  await expect(node(page, "시스템 기획자")).toBeVisible();
});

test("search highlights matches and points to the detailed level", async ({ page }) => {
  await page.getByRole("searchbox").fill("모델러");
  await expect(page.getByRole("button", { name: /세부 보기에서 \d+개 더 보기/ })).toBeVisible();
});

test("clicking a node opens the role panel", async ({ page }) => {
  await node(page, "PD").click({ force: true });
  await expect(page.getByRole("complementary")).toContainText("PD");
});

test("collaboration flows toggle shows a count and hint", async ({ page }) => {
  await page.getByRole("button", { name: /협업 흐름/ }).click();
  await expect(page.getByText("노드를 누르면 그 역할이 주고받는 것을 보여 줘요.")).toBeVisible();
});

test("switching language translates the UI", async ({ page }) => {
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.getByRole("button", { name: "Org chart" })).toBeVisible();
});

test("genre templates are grouped and load", async ({ page }) => {
  await chartSelect(page).selectOption("mobile-live-rpg");
  await expect(node(page, "운영팀")).toBeVisible();
});

test("saves the chart as a PNG", async ({ page }) => {
  await page.getByRole("button", { name: "English", exact: true }).click();
  await page.getByRole("button", { name: "Save as image" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /^PNG/ }).click();
  await expectPng(await download, "Typical mid-size studio.png");
});
