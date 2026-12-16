import { expect, test } from "@playwright/test";
import { goToProcessTab, openApp } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await goToProcessTab(page);
  await page.getByRole("button", { name: "이 프로세스로 시작" }).click();
  await expect(page.getByLabel("프로세스 이름")).toBeVisible();
});

test("adds a role to a phase and changes its involvement", async ({ page }) => {
  const phase = page.locator("article").first();
  await phase.getByRole("button", { name: "+ 역할 추가" }).click();
  await page.getByLabel("추가할 역할 검색").fill("TA");
  await page.getByLabel("추가할 역할 검색").press("Enter");
  const involvement = phase.getByLabel("TA 참여 수준");
  await expect(involvement).toHaveValue("core");
  await involvement.selectOption("support");

  await page.getByRole("button", { name: "보기", exact: true }).click();
  await expect(page.locator("article").first().getByRole("button", { name: "TA" })).toBeVisible();
});

test("gate criteria commit on blur, and deciders come from phase roles", async ({ page }) => {
  const phase = page.locator("article").nth(1);
  const gate = phase.getByLabel(/게이트 통과 기준/);
  // Replaces bilingual template criteria: cleared lines must not leave the English text behind.
  await gate.fill("첫 줄 기준\n\n둘째 줄 기준");
  await gate.blur();
  await expect(gate).toHaveValue("첫 줄 기준\n둘째 줄 기준");
  await expect(phase.getByText("결정하는 역할")).toBeVisible();
});

test("deletes a phase after confirming, and undo brings it back", async ({ page }) => {
  const phaseNames = page.getByLabel("단계 이름");
  await expect(phaseNames).toHaveCount(5);
  page.on("dialog", (dialog) => void dialog.accept());
  // Edits within 600 ms merge into one undo step; start after a pause like a person would.
  await page.waitForTimeout(700);
  await page.locator("article").last().getByRole("button", { name: "단계 삭제" }).click();
  await expect(phaseNames).toHaveCount(4);
  await page.keyboard.press("Control+z");
  await expect(phaseNames).toHaveCount(5);
  // Undoing further must not remove the process itself (it was just created).
  await page.keyboard.press("Control+z");
  await expect(phaseNames).toHaveCount(5);
});

test("moves a phase earlier", async ({ page }) => {
  const second = page.locator("article").nth(1);
  const name = await second.getByLabel("단계 이름").inputValue();
  await second.getByRole("button", { name: "앞으로" }).click();
  await expect(page.locator("article").first().getByLabel("단계 이름")).toHaveValue(name);
});

test("brings in phases from another method, combining kanban into one phase", async ({ page }) => {
  await page.getByRole("button", { name: "+ 다른 프로세스에서 단계 가져오기" }).click();
  const panel = page.getByRole("region", { name: "다른 프로세스에서 단계 가져오기" });
  await panel.getByLabel("가져올 프로세스").selectOption("kanban");
  await expect(panel.getByLabel("'칸반'을(를) 한 단계로 묶기")).toBeChecked();
  await panel.getByRole("button", { name: "단계 1개 가져오기" }).click();
  const names = page.getByLabel("단계 이름");
  await expect(names).toHaveCount(6);
  await expect(names.last()).toHaveValue("칸반");
  await expect(page.getByLabel("진행 방식")).toHaveValue("hybrid");

  await page.getByRole("button", { name: "+ 다른 프로세스에서 단계 가져오기" }).click();
  await panel.getByLabel("가져올 프로세스").selectOption("scrum");
  await panel.getByLabel("넣을 위치").selectOption({ label: "버티컬 슬라이스 다음에" });
  await panel.getByRole("checkbox", { name: "백로그 구성" }).uncheck();
  await panel.getByRole("checkbox", { name: "릴리스" }).uncheck();
  await panel.getByRole("button", { name: "단계 1개 가져오기" }).click();
  await expect(names).toHaveCount(7);
  await expect(names.nth(2)).toHaveValue("스프린트");
});
