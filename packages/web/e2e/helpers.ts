import { readFile } from "node:fs/promises";
import { type Download, expect, type Locator, type Page } from "@playwright/test";

/**
 * Checks a downloaded image: real PNG bytes and the expected name.
 * Tests export in English because headless Chromium drops non-ASCII download names
 * (real browsers keep Korean names).
 */
export async function expectPng(download: Download, fileName: string) {
  expect(download.suggestedFilename()).toBe(fileName);
  const bytes = await readFile(await download.path());
  expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
}

/** A chart node by visible text (first match). */
export const node = (page: Page, text: string): Locator =>
  page.locator(".react-flow__node").filter({ hasText: text }).first();

/** Waits until the chart's layout has settled (ELK runs async, then the view fits). */
export async function settle(page: Page) {
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  let last = "";
  await expect
    .poll(
      async () => {
        const box = await page.locator(".react-flow__viewport").getAttribute("style");
        const same = box === last;
        last = box ?? "";
        return same;
      },
      { intervals: [250] },
    )
    .toBe(true);
}

export async function openApp(page: Page) {
  // Tests start past the first-visit tour; onboarding.e2e.ts covers the tour itself.
  await page.addInitScript(() => localStorage.setItem("gamedev-org-kit:welcomed", "1"));
  await page.goto("/");
  await settle(page);
}

export const chartSelect = (page: Page) => page.getByLabel("조직도 선택");

/** Starts an editable copy of the current template and waits for edit mode. */
export async function startFromTemplate(page: Page) {
  await page.getByRole("button", { name: "이 템플릿으로 시작" }).click();
  await expect(page.getByRole("button", { name: "실행 취소" })).toBeVisible();
  await settle(page);
}

export async function goToProcessTab(page: Page) {
  await page.getByRole("button", { name: "개발 프로세스" }).click();
  await expect(page.getByRole("button", { name: "마일스톤 기반" })).toBeVisible();
}

/**
 * Removes the File System Access API so browser-fs-access falls back to a file input
 * (open) and a download link (save), which Playwright can drive. Call before page.goto.
 */
export async function useLegacyFilePickers(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    delete w.showOpenFilePicker;
    delete w.showSaveFilePicker;
  });
}
