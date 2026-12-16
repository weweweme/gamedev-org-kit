import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

test("compares the plan with finished phases and real spending", async ({ page }) => {
  // A fixed "today" inside the plan, so statuses and the current month are stable.
  await page.clock.setFixedTime(new Date("2027-03-15T10:00:00"));
  await openApp(page);
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByLabel("출시까지 (개월)").fill("12");
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByRole("button", { name: "초안 만들기" }).click();

  await page.getByRole("button", { name: "진행 상황" }).click();
  await expect(page.getByText("실제로 끝난 단계의 날짜")).toBeVisible();

  // The first phase finished a week after its planned end.
  const phases = page.getByRole("region", { name: "단계별 진행" });
  const first = phases.getByRole("row").nth(1);
  const plannedEnd = (await first.getByRole("cell").nth(1).textContent()) ?? "";
  expect(plannedEnd).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await first
    .getByRole("textbox")
    .or(first.locator('input[type="date"]'))
    .fill(addDays(plannedEnd, 7));
  await expect(first).toContainText("7일 늦음");
  await expect(first).toContainText("완료");
  const launch = page.getByText("예상 출시").locator("..");
  await expect(launch).toContainText("7일 늦음");

  // January cost 1,000,000 more than planned.
  const spending = page.getByRole("region", { name: "달별 실제 지출" });
  const jan = spending.getByRole("row").nth(1);
  const planned = Number(
    ((await jan.getByRole("cell").nth(1).textContent()) ?? "").replace(/\D/g, ""),
  );
  await spending
    .getByLabel(/2027.*1.*실제 지출/)
    .first()
    .fill(String(planned + 1_000_000));
  await expect(jan).toContainText("+");
  await expect(jan).toContainText("1,000,000");
  await expect(page.getByText("지금까지 쓴 돈").locator("..")).toContainText("1개월 기록");
  // March is "today".
  await expect(spending.getByRole("row").nth(3)).toContainText("오늘");

  // Saved with the plan.
  await page.waitForTimeout(800); // the autosave pause
  await page.reload();
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByRole("button", { name: "진행 상황" }).click();
  await expect(
    page.getByRole("region", { name: "단계별 진행" }).getByRole("row").nth(1),
  ).toContainText("7일 늦음");
});

test("breaks a phase into work items with owners, and finishes it when they are done", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2027-01-10T10:00:00"));
  await openApp(page);
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByLabel("출시까지 (개월)").fill("12");
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByRole("button", { name: "초안 만들기" }).click();
  await page.getByRole("button", { name: "진행 상황" }).click();

  const work = page.getByRole("region", { name: "단계별 할 일" });
  // The running phase is open; add two items, the first with an owner.
  const title = work.getByLabel(/새 할 일$/).first();
  await title.fill("핵심 루프 프로토타입");
  await work
    .getByLabel(/새 할 일 담당$/)
    .first()
    .selectOption({ index: 1 });
  await work.getByRole("button", { name: "추가" }).first().click();
  // The owner stays picked for the next item; clear it.
  await work
    .getByLabel(/새 할 일 담당$/)
    .first()
    .selectOption("");
  await title.fill("플레이테스트");
  await title.press("Enter");
  await expect(work.getByLabel("핵심 루프 프로토타입 담당")).not.toHaveValue("");
  await expect(work.getByText("0/2 완료").first()).toBeVisible();

  // Show only one owner's items.
  await work.getByLabel("담당별 보기").selectOption({ index: 1 });
  await expect(work.getByLabel("플레이테스트 상태")).toHaveCount(0);
  await work.getByLabel("담당별 보기").selectOption("");

  await work.getByLabel("핵심 루프 프로토타입 상태").selectOption("done");
  await expect(
    page.getByRole("region", { name: "단계별 진행" }).getByRole("row").nth(1),
  ).toContainText("1/2");
  // A due date already behind us: marked late, and raised as an alert.
  await work.getByLabel("플레이테스트 기한").fill("2027-01-05");
  await expect(work.getByText("기한 지남 1")).toBeVisible();
  await page.getByRole("button", { name: /^알림 \(읽지 않음/ }).click();
  await expect(
    page.getByRole("region", { name: "알림" }).getByText(/기한이 지난 할 일이 1개 있어요/),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await work.getByLabel("플레이테스트 상태").selectOption("done");
  await expect(work.getByText("기한 지남 1")).toHaveCount(0);
  await expect(work.getByText("이 단계의 할 일을 모두 끝냈어요.")).toBeVisible();
  await work.getByRole("button", { name: "2027-01-10 완료로 적기" }).click();
  const first = page.getByRole("region", { name: "단계별 진행" }).getByRole("row").nth(1);
  await expect(first.locator('input[type="date"]')).toHaveValue("2027-01-10");
  await expect(first).toContainText("2/2");
  await expect(work.getByText("이 단계의 할 일을 모두 끝냈어요.")).toHaveCount(0);

  // Rename, then saved with the plan.
  const rename = work.getByLabel("플레이테스트 이름");
  await rename.fill("플레이테스트 5명");
  await rename.press("Enter");
  await page.waitForTimeout(800);
  await page.reload();
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByRole("button", { name: "진행 상황" }).click();
  const after = page.getByRole("region", { name: "단계별 할 일" });
  await after.locator("summary").first().click();
  await expect(after.getByLabel("플레이테스트 5명 상태")).toHaveValue("done");
});
