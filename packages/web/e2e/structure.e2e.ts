import { expect, test } from "@playwright/test";
import { node, openApp, settle } from "./helpers";

test.beforeEach(async ({ page }) => openApp(page));

test("a structure variant explains itself and moves nodes", async ({ page }) => {
  await page.getByLabel("구조").selectOption({ label: "AD·PD 분리형" });
  await settle(page);
  await expect(page.getByText(/AD가 아트를, PD가 아트를 제외한 업무를 총괄/)).toBeVisible();
  // With AD as a peer, PD's total no longer includes the art team.
  const before = "총 52명";
  await expect(node(page, "PD")).not.toContainText(before);
  await page.getByLabel("구조").selectOption({ label: "기본" });
  await settle(page);
  await expect(node(page, "PD")).toContainText(before);
});

test("folding to teams shows +N, and expand all restores", async ({ page }) => {
  await page.getByRole("button", { name: "세부", exact: true }).click();
  await settle(page);
  await expect(node(page, "시스템 기획자")).toBeVisible();
  await page.getByRole("button", { name: "팀 단위로 접기" }).click();
  await settle(page);
  await expect(node(page, "시스템 기획자")).toHaveCount(0);
  await expect(node(page, "기획팀")).toContainText(/\+\d+/);
  await page.getByRole("button", { name: "모두 펼치기" }).click();
  await settle(page);
  await expect(node(page, "시스템 기획자")).toBeVisible();
});

test("the role library searches and filters", async ({ page }) => {
  await page.getByRole("button", { name: "역할 라이브러리" }).click();
  const search = page.getByLabel("역할 라이브러리 검색");
  await expect(search).toBeVisible();
  const total = await page.getByText(/^\d+개 역할$/).textContent();

  await search.fill("Animator");
  await expect(page.getByText(/^\d+개 역할$/)).not.toHaveText(total ?? "");
  await expect(page.getByRole("main").getByText("애니메이터").first()).toBeVisible();

  await page.getByRole("button", { name: "필터 초기화" }).click();
  await expect(page.getByText(/^\d+개 역할$/)).toHaveText(total ?? "");

  await page.getByRole("button", { name: /^QA/ }).first().click();
  await expect(page.getByRole("main").getByText("QA 테스터").first()).toBeVisible();
  await expect(page.getByRole("main").getByText("애니메이터")).toHaveCount(0);
});
