import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  chartSelect,
  goToProcessTab,
  node,
  openApp,
  settle,
  startFromTemplate,
  useLegacyFilePickers,
} from "./helpers";

test.beforeEach(async ({ page }) => {
  await useLegacyFilePickers(page);
  await openApp(page);
});

test("saves a chart as YAML and opens it in a fresh profile", async ({ page, browser }) => {
  await chartSelect(page).selectOption("indie");
  await startFromTemplate(page);
  await page.getByLabel("조직도 이름").fill("왕복 테스트 팀");
  await page.waitForTimeout(700); // let the edit settle into one undo step

  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  const download = await saved;
  expect(download.suggestedFilename()).toMatch(/\.yaml$/);
  const path = await download.path();
  const text = await readFile(path, "utf8");
  expect(text).toContain("yaml-language-server: $schema=");
  expect(text).toContain("왕복 테스트 팀");
  await expect(page.getByText("파일 저장 안 됨")).toHaveCount(0);

  const context = await browser.newContext({
    locale: "ko-KR",
    viewport: { width: 1600, height: 1000 },
  });
  const other = await context.newPage();
  await useLegacyFilePickers(other);
  await openApp(other);
  const chooser = other.waitForEvent("filechooser");
  await other.getByRole("button", { name: "열기", exact: true }).click();
  await (await chooser).setFiles(path);
  await expect(other.getByText(/을\(를\) 열었어요/)).toBeVisible();
  await settle(other);
  await expect(chartSelect(other).locator("option:checked")).toHaveText("왕복 테스트 팀");
  await expect(node(other, "대표 / PD")).toBeVisible();
  await context.close();
});

test("rejects a file that is not a chart", async ({ page }) => {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "열기", exact: true }).click();
  await (await chooser).setFiles({
    name: "notes.yaml",
    mimeType: "text/yaml",
    buffer: Buffer.from("title: just notes\nitems: [1, 2]\n"),
  });
  await expect(page.getByText("notes.yaml은(는) 조직도 파일 형식이 아니에요")).toBeVisible();
});

test("warns about unknown roles when opening a chart", async ({ page }) => {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "열기", exact: true }).click();
  await (await chooser).setFiles({
    name: "ghost.yaml",
    mimeType: "text/yaml",
    buffer: Buffer.from(
      [
        "schemaVersion: 1",
        "id: ghost-team",
        "name: { ko: 유령 팀 }",
        "nodes:",
        "  - { id: g, role: ghost-hunter, level: simple }",
        "",
      ].join("\n"),
    ),
  });
  await expect(
    page.getByText("ghost.yaml을(를) 열었지만 라이브러리에 없는 역할이 있어요"),
  ).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: '"ghost-hunter"' })).toBeVisible();
});

test("saves a process as YAML and opens it back", async ({ page }) => {
  await goToProcessTab(page);
  await page.getByRole("button", { name: "이 프로세스로 시작" }).click();
  await page.getByLabel("프로세스 이름").fill("파일 왕복 프로세스");
  await page.waitForTimeout(700);

  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  const path = await (await saved).path();
  expect(await readFile(path, "utf8")).toContain("파일 왕복 프로세스");

  // Remove the copy, then bring it back from the file.
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "삭제", exact: true }).click();
  await expect(page.getByRole("button", { name: "파일 왕복 프로세스" })).toHaveCount(0);

  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "열기", exact: true }).click();
  await (await chooser).setFiles(path);
  await expect(page.getByRole("button", { name: "파일 왕복 프로세스" })).toBeVisible();
});
