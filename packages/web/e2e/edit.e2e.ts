import { expect, test } from "@playwright/test";
import { chartSelect, node, openApp, settle, startFromTemplate } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await chartSelect(page).selectOption("indie");
  await startFromTemplate(page);
});

test("adds a child node from the role picker and undoes it", async ({ page }) => {
  await node(page, "대표 / PD").click({ force: true });
  await page.getByRole("button", { name: "+ 하위 추가" }).click();
  await page.getByLabel("추가할 역할 검색").fill("이펙터");
  await page.getByLabel("추가할 역할 검색").press("Enter");
  await expect(node(page, "이펙터")).toBeVisible();
  await page.getByRole("button", { name: "실행 취소" }).click();
  await expect(node(page, "이펙터")).toHaveCount(0);
  // Nothing older to undo: the copy itself stays.
  await expect(page.getByRole("button", { name: "실행 취소" })).toBeDisabled();
  await expect(node(page, "대표 / PD")).toBeVisible();
});

test("creates a custom role from a typed name", async ({ page }) => {
  await node(page, "대표 / PD").click({ force: true });
  await page.getByRole("button", { name: "+ 하위 추가" }).click();
  await page.getByLabel("추가할 역할 검색").fill("픽셀 아티스트");
  await page.getByRole("button", { name: "'픽셀 아티스트' 새 역할로 만들기" }).click();
  await expect(node(page, "픽셀 아티스트")).toBeVisible();
  await expect(page.getByLabel("역할 이름", { exact: true })).toHaveValue("픽셀 아티스트");
});

test("assigns people and shows assigned/headcount", async ({ page }) => {
  await node(page, "클라이언트 프로그래머").click({ force: true });
  const add = page.getByLabel("추가할 사람 이름");
  await add.fill("김하나");
  await add.press("Enter");
  await expect(node(page, "클라이언트 프로그래머")).toContainText("1/2명");
});

test("adds and removes a role the position also covers", async ({ page }) => {
  await node(page, "대표 / PD").click({ force: true });
  await page.getByRole("button", { name: "+ 역할 추가" }).click();
  await page.getByLabel("추가할 역할 검색").fill("마케터");
  await page.getByLabel("추가할 역할 검색").press("Enter");
  await expect(node(page, "대표 / PD")).toContainText("역할 +1");
  await expect(page.getByRole("list", { name: "함께 맡는 역할" })).toContainText("마케터");
  await page.getByRole("button", { name: "마케터 빼기" }).click();
  await expect(node(page, "대표 / PD")).not.toContainText("역할 +");
});

test("drags a node onto another to move it", async ({ page }) => {
  const source = node(page, "서버 프로그래머");
  const target = node(page, "기획팀");
  const from = await source.boundingBox();
  if (!from) throw new Error("source not laid out");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10);
  // Measure the target after the drag has started, in case the view shifted.
  const to = await target.boundingBox();
  if (!to) throw new Error("target not laid out");
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 20 });
  // The drop target lights up before release.
  await expect(target.locator("div").first()).toHaveClass(/ring-indigo-400/);
  await page.mouse.up();
  await expect(page.getByText(/서버 프로그래머을\(를\) 기획팀 아래로 옮겼어요/)).toBeVisible();
});

test("edits survive a reload (IndexedDB drafts)", async ({ page }) => {
  await node(page, "대표 / PD").click({ force: true });
  await page.getByLabel("표시 이름").fill("스튜디오 대표");
  await expect(node(page, "스튜디오 대표")).toBeVisible();
  await page.waitForTimeout(800); // drafts are written after a short pause
  await page.reload();
  await settle(page);
  // The copy is kept under "My charts" in the chart picker.
  const myCharts = chartSelect(page).locator('optgroup[label="내 조직도"] option');
  await expect(myCharts).toHaveCount(1);
  await chartSelect(page).selectOption((await myCharts.first().getAttribute("value")) ?? "");
  await settle(page);
  await expect(node(page, "스튜디오 대표")).toBeVisible();
});

test("share link opens the chart in a fresh browser profile without names", async ({
  page,
  browser,
}) => {
  await node(page, "대표 / PD").click({ force: true });
  const add = page.getByLabel("추가할 사람 이름");
  await add.fill("김하나");
  await add.press("Enter");
  await page.getByRole("button", { name: "공유 링크" }).click();
  const url = await page.getByLabel("공유 링크", { exact: true }).inputValue();
  expect(url).toContain("#share=1.");

  const other = await browser.newContext({
    locale: "ko-KR",
    viewport: { width: 1600, height: 1000 },
  });
  const receiver = await other.newPage();
  await receiver.goto(url);
  await expect(receiver.getByText(/내 조직도에 추가했어요/)).toBeVisible();
  await expect(receiver).toHaveURL(/^[^#]*$/);
  await node(receiver, "대표 / PD").click({ force: true });
  await expect(receiver.getByText("이 자리의 사람")).toHaveCount(0);
  await other.close();
});

test("contribution export checks the files and hands them to GitHub", async ({ page }) => {
  await page.getByRole("button", { name: "기여용 내보내기" }).click();
  const dialog = page.getByRole("dialog", { name: "저장소에 기여하기" });
  // Checked the way CI will, against the bundled library.
  await expect(dialog.getByText("CI 데이터 검사를 통과하는 파일이에요.")).toBeVisible();
  const files = dialog.getByRole("region", { name: "파일" });
  const first = files.getByRole("link", { name: "GitHub에서 열기" }).first();
  await expect(first).toHaveAttribute(
    "href",
    /^https:\/\/github\.com\/weweweme\/gamedev-org-kit\/(new\/main\?filename=data%2Forgs%2F[^&]+(&value=.+)?$|edit\/main\/data\/orgs\/)/,
  );
  // A long file goes by the clipboard: GitHub's editor opens empty to paste into.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await first.evaluate((a) => a.setAttribute("target", "_self"));
  await first.evaluate((a) => a.addEventListener("click", (e) => e.preventDefault()));
  await first.click();
  await expect(files.getByRole("status")).toContainText("내용을 복사했어요");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("schemaVersion");
  await expect(dialog.getByRole("link", { name: "GitHub 업로드 페이지" })).toHaveAttribute(
    "href",
    "https://github.com/weweweme/gamedev-org-kit/upload/main",
  );

  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "zip 받기" }).click();
  expect((await download).suggestedFilename()).toMatch(/^contribution-.+\.zip$/);
  await expect(page.getByText(/기여용 파일 \d+개를 zip으로/)).toBeVisible();
});
