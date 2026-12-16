import { expect, test } from "@playwright/test";
import { expectPng, goToProcessTab, openApp } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await goToProcessTab(page);
});

test("applies an org chart and finds gaps", async ({ page }) => {
  await page.getByLabel("적용할 조직도").selectOption("indie");
  await expect(page.getByText("인디 개발팀 (5~10명) 기준 점검")).toBeVisible();
  await expect(page.getByText(/^빈자리 \d+$/).first()).toBeVisible();
  await expect(page.getByText("단계별 투입 인원")).toBeVisible();
});

test("a fully staffed chart reports no gaps", async ({ page }) => {
  await page.getByRole("button", { name: "라이브 업데이트 사이클" }).click();
  await page.getByLabel("적용할 조직도").selectOption("mobile-live-rpg");
  await expect(page.getByText("모든 단계의 역할이 채워져 있어요.")).toBeVisible();
});

test("a solo chart covers roles through extra hats", async ({ page }) => {
  await page.getByLabel("적용할 조직도").selectOption("solo");
  await expect(page.getByText("1인 개발 (1명 + 외주) 기준 점검")).toBeVisible();
  await expect(page.locator('[title*="1인 개발자 (함께 맡음)"]').first()).toBeVisible();
  // The solo dev is the whole core team in every phase; contractors are counted apart.
  const chart = page.locator("section", { hasText: "단계별 투입 인원" });
  const release = chart.getByRole("listitem").filter({ hasText: "출시 준비" });
  await expect(release).toContainText("1명");
  await expect(release).toContainText("+ 선택");
  await expect(chart.getByTestId("optional-segment").first()).toBeVisible();
});

test("edits a copy of a process and keeps it after reload", async ({ page }) => {
  await page.getByRole("button", { name: "이 프로세스로 시작" }).click();
  const name = page.getByLabel("프로세스 이름");
  await name.fill("우리 팀 마일스톤");
  const firstPhase = page.locator("article").first();
  await firstPhase.getByRole("button", { name: "+ 이 뒤에 단계 추가" }).click();
  await expect(page.locator("article")).toHaveCount(6);
  await page.waitForTimeout(800);
  await page.reload();
  await goToProcessTab(page);
  await expect(page.getByRole("button", { name: "우리 팀 마일스톤" })).toBeVisible();
});

test("saves the process view as a PNG", async ({ page }) => {
  await page.getByRole("button", { name: "English", exact: true }).click();
  await page.getByRole("button", { name: "Save as image" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /^PNG/ }).click();
  await expectPng(await download, "Milestone-driven.png");
});
