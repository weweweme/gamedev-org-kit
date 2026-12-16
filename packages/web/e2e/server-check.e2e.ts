import { expect, test } from "@playwright/test";
import { accountPanel, fakeCloud, signIn } from "./fakeCloud";
import { openApp } from "./helpers";

test("the server check goes step by step and says what to fix", async ({ page }) => {
  const cloud = fakeCloud();
  await cloud.install(page, "alice");
  await openApp(page);

  // Signed out: what can be checked without an account.
  let panel = await accountPanel(page);
  await panel.getByRole("button", { name: "서버 점검" }).click();
  let dialog = page.getByRole("dialog", { name: "서버 점검" });
  const results = dialog.getByRole("list", { name: "점검 결과" });
  await expect(dialog.getByRole("status")).toHaveText("점검을 마쳤어요. 막힌 곳이 없어요.");
  await expect(results.getByRole("listitem").filter({ hasText: "서버 연결" })).toContainText(
    "응답해요.",
  );
  await expect(results.getByRole("listitem").filter({ hasText: "공개 링크" })).toBeVisible();
  await expect(results.getByRole("listitem").filter({ hasText: "DB 마이그레이션" })).toContainText(
    "로그인하면 점검해요.",
  );
  await page.keyboard.press("Escape");

  // Signed in, with a migration missing, Google off on the server, and the job never run.
  cloud.server.info.migrations = cloud.server.info.migrations?.slice(0, -1) ?? null;
  cloud.server.providers.google = false;
  cloud.server.info.last_run = null;
  panel = await signIn(page);
  await panel.getByRole("button", { name: "서버 점검" }).click();
  dialog = page.getByRole("dialog", { name: "서버 점검" });
  await expect(dialog.getByRole("status")).toHaveText("고칠 곳이 2개 있어요.");
  const item = (name: string) => results.getByRole("listitem").filter({ hasText: name });
  await expect(item("DB 마이그레이션")).toContainText(/아직 적용되지 않았어요: \d{14}/);
  await expect(item("DB 마이그레이션")).toContainText("Apply database migrations");
  await expect(item("로그인 방법")).toContainText(
    "앱에는 google 버튼이 있지만 서버에서 꺼져 있어요.",
  );
  await expect(item("작업 공간")).toContainText("소유자");
  await expect(item("실시간 연결")).toContainText("연결돼요.");
  await expect(item("Slack·Discord 예약 작업")).toContainText("아직 실행 기록은 없어요");
  await expect(item("로그인").first()).toBeVisible();

  // Fixed on the server: check again.
  cloud.server.info.migrations = null;
  cloud.server.providers.google = true;
  await dialog.getByRole("button", { name: "다시 점검" }).click();
  await expect(item("DB 마이그레이션")).toContainText("적용 기록을 읽지 못했어요.");
  await expect(dialog.getByRole("status")).toHaveText("점검을 마쳤어요. 막힌 곳이 없어요.");
});
