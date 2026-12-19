import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { openApp, useLegacyFilePickers } from "./helpers";

test.beforeEach(async ({ page }) => {
  await useLegacyFilePickers(page);
});

async function newSoloPlan(page: Page) {
  await openApp(page);
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByRole("tab", { name: "직접 고르기" }).click();
  await expect(page.getByRole("heading", { name: "새 계획" })).toBeVisible();
  await page.getByLabel("계획 이름").fill("1인 타이쿤");
  await page.getByLabel("조직도", { exact: true }).selectOption("solo");
  await page.getByLabel("프로세스", { exact: true }).selectOption("milestone");
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByRole("button", { name: "만들기" }).click();
  for (const [name, months] of [
    ["마일스톤 계획", "1"],
    ["버티컬 슬라이스", "4"],
    ["프로덕션 마일스톤", "10"],
    ["출시 준비", "3"],
  ] as const) {
    await page.getByLabel(`${name} 기간(개월)`).fill(months);
  }
  await page.getByLabel("1인 개발자 월 비용").fill("3000000");
  await page.getByRole("button", { name: "+ 자금" }).click();
  await page.getByLabel("자금 이름").fill("개인 자금");
  await page.getByLabel("개인 자금 금액").fill("40000000");
}

test("plans a solo project: schedule, salary, funding, and runway", async ({ page }) => {
  await newSoloPlan(page);
  await expect(page.getByText("2027.01 – 2028.06")).toBeVisible();
  // 18 months × 3,000,000 = 54,000,000 against 40,000,000: runs out in the 14th month.
  await expect(page.getByText("5,400만 원").first()).toBeVisible();
  await expect(page.getByText("2028.02 소진")).toBeVisible();
  await expect(page.getByRole("img", { name: "월말 남은 자금" })).toBeVisible();
  await expect(page.getByLabel("1인 개발자 월 비용")).toHaveValue("3,000,000");
  await expect(page.getByText("2027.01 합류")).toBeVisible();

  // A grant mid-way keeps the project funded to the end.
  await page.getByRole("button", { name: "+ 자금" }).click();
  await page.getByLabel("자금 이름").nth(1).fill("지원금");
  await page.getByLabel("지원금 금액").fill("30000000");
  await expect(page.getByText("1,600만 원 남음")).toBeVisible();
  await expect(page.getByText("같은 지출이면 5개월 더 버텨요")).toBeVisible();
});

test("adds a fixed-price contract to an optional position", async ({ page }) => {
  await newSoloPlan(page);
  const trailer = page.getByRole("listitem").filter({ hasText: "트레일러 편집 (외주)" });
  await trailer.getByRole("button", { name: "+ 건당 계약" }).click();
  await page.getByLabel("트레일러 편집 (외주) 계약 금액").fill("3000000");
  await expect(page.getByText("외주 300만 원", { exact: false })).toBeVisible();
  const hiring = page.locator("section").filter({ hasText: "합류 일정" });
  await expect(hiring.getByRole("row").filter({ hasText: "트레일러 편집 (외주)" })).toContainText(
    "2028.04",
  );
});

test("keeps plans across reloads", async ({ page }) => {
  await newSoloPlan(page);
  await page.waitForTimeout(700);
  await page.reload();
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await expect(page.getByLabel("계획", { exact: true })).toHaveValue(/my-plan/);
  await expect(page.getByLabel("1인 개발자 월 비용")).toHaveValue("3,000,000");
});

test("saves a plan as YAML and opens it in a fresh profile", async ({ page, browser }) => {
  await newSoloPlan(page);
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "파일로 저장" }).click();
  const path = await (await saved).path();
  const text = await readFile(path, "utf8");
  expect(text).toContain("plan.schema.json");
  expect(text).toContain("1인 타이쿤");
  expect(text).toContain("monthly: 3000000");

  const context = await browser.newContext({
    locale: "ko-KR",
    viewport: { width: 1600, height: 1000 },
  });
  const other = await context.newPage();
  await useLegacyFilePickers(other);
  await openApp(other);
  await other.getByRole("button", { name: "계획", exact: true }).click();
  await other.getByRole("tab", { name: "직접 고르기" }).click();
  await other.getByRole("button", { name: "만들기" }).click();
  const chooser = other.waitForEvent("filechooser");
  await other.getByRole("button", { name: "파일 열기" }).click();
  await (await chooser).setFiles(path);
  await expect(other.getByText(/을\(를\) 열었어요/)).toBeVisible();
  await expect(other.getByLabel("계획", { exact: true }).locator("option:checked")).toHaveText(
    "1인 타이쿤",
  );
  await expect(other.getByLabel("1인 개발자 월 비용")).toHaveValue("3,000,000");
  await context.close();
});

test("exports monthly CSV and a markdown summary", async ({ page }) => {
  await newSoloPlan(page);
  const csvDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "내보내기" }).click();
  await page.getByRole("button", { name: /^CSV/ }).click();
  const csv = await readFile(await (await csvDownload).path(), "utf8");
  const lines = csv.replace(/^\uFEFF/, "").split("\n");
  expect(lines[0]).toBe("월,단계,투입 인원,인건비,외주,고정비,지출 합계,들어온 돈,남은 자금");
  expect(lines[1]).toBe("2027-01,마일스톤 계획,1,3000000,0,0,3000000,40000000,37000000");
  expect(lines).toHaveLength(19);

  const mdDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "내보내기" }).click();
  await page.getByRole("button", { name: /^마크다운/ }).click();
  const md = await readFile(await (await mdDownload).path(), "utf8");
  expect(md).toContain("# 1인 타이쿤");
  expect(md).toContain("- 자금 소진: 2028.02");
  expect(md).toContain("## 단계별 비용");
  expect(md).toContain("| 1인 개발자 | 2027.01 | 1 | 54,000,000원 |");
});

test("a share link carries the schedule, and costs only when asked", async ({ page, browser }) => {
  await newSoloPlan(page);
  await page.getByRole("button", { name: "공유 링크" }).click();
  const link = page.getByLabel("공유 링크", { exact: true });
  await expect(link).toHaveValue(/#plan=1\./);
  const scheduleOnly = await link.inputValue();
  await page.getByLabel("비용과 자금 포함").check();
  await expect(page.getByLabel("공유 링크", { exact: true })).not.toHaveValue(scheduleOnly);

  const context = await browser.newContext({
    locale: "ko-KR",
    viewport: { width: 1600, height: 1000 },
  });
  const receiver = await context.newPage();
  await receiver.goto(scheduleOnly);
  await expect(receiver.getByText(/공유받은 계획 '1인 타이쿤'을\(를\) 추가했어요/)).toBeVisible();
  await expect(receiver.getByText(/비용 없이 공유된 계획이라 금액이 모두 0원/)).toBeVisible();
  await expect(receiver.getByLabel("프로덕션 마일스톤 기간(개월)")).toHaveValue("10");
  await expect(receiver.getByLabel("1인 개발자 월 비용")).toHaveValue("");
  await context.close();
});

test("plans sprints as cycles and shows them on the calendar", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByRole("tab", { name: "직접 고르기" }).click();
  await page.getByLabel("조직도", { exact: true }).selectOption("indie");
  await page.getByLabel("프로세스", { exact: true }).selectOption("scrum");
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByRole("button", { name: "만들기" }).click();
  await page.getByLabel("백로그 구성 기간 단위").selectOption("weeks");
  await page.getByLabel("백로그 구성 기간(주)").fill("4");
  await page.getByLabel("스프린트 기간 단위").selectOption("cycles");
  await page.getByLabel("스프린트 한 주기(주)").fill("2");
  await page.getByLabel("스프린트 반복 횟수").fill("20");
  await page.getByLabel("릴리스 기간(개월)").fill("1");
  // 4 weeks from 1/1, then 20 two-week sprints (280 days) from 1/29.
  await expect(page.getByText("2027.01.29 – 2027.11.04").first()).toBeVisible();
  const phases = page.locator("section").filter({ hasText: "단계별 비용" });
  await expect(phases.getByRole("row").filter({ hasText: "스프린트" })).toContainText("2주 × 20회");
});

test("schedules a concurrent process as one span", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByRole("tab", { name: "직접 고르기" }).click();
  await page.getByLabel("프로세스", { exact: true }).selectOption("kanban");
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByRole("button", { name: "만들기" }).click();
  await expect(page.getByText(/동시에 돌아요/)).toBeVisible();
  await page.getByLabel("전체 기간 기간(개월)").fill("6");
  await expect(page.getByText("2027.01 – 2027.06").first()).toBeVisible();
  await expect(page.getByText("6개월", { exact: true })).toBeVisible();
});

test("drafts a whole plan from a few answers", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByRole("radio", { name: "5~10명" }).check({ force: true });
  await expect(page.getByLabel("조직도", { exact: true })).toHaveValue("indie");
  await expect(page.getByLabel("개발 방식")).toHaveValue("scrum");
  await page.getByLabel("출시까지 (개월)").fill("12");
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByLabel("1인당 평균 월 인건비").fill("4000000");
  await page.getByLabel("시작 자금").fill("300000000");
  await page.getByRole("button", { name: "초안 만들기" }).click();

  await expect(page.getByLabel("계획", { exact: true }).locator("option:checked")).toHaveText(
    "인디 개발팀 (5~10명) · 스크럼",
  );
  // Sprints come as two-week cycles; every staff position has the average rate.
  await expect(page.getByLabel("스프린트 한 주기(주)")).toHaveValue("2");
  await expect(page.getByLabel("대표 / PD 월 비용")).toHaveValue("4,000,000");
  await expect(page.getByText("확인할 것")).toHaveCount(0);
  await expect(page.getByText(/남음|소진/).first()).toBeVisible();
});

test("fills the draft from a one-line description with the user's API key", async ({ page }) => {
  let sent: { headers: Record<string, string>; body: Record<string, unknown> } | undefined;
  await page.route("https://api.anthropic.com/v1/messages", async (route) => {
    const request = route.request();
    sent = { headers: request.headers(), body: request.postDataJSON() };
    await route.fulfill({
      json: {
        content: [
          { type: "text", text: "채운다." },
          {
            type: "tool_use",
            id: "toolu_1",
            name: "fill_plan_draft",
            input: {
              size: "solo",
              org: "solo",
              process: "milestone",
              devMonths: 18,
              liveMonths: 0,
              start: "2027-03",
              salary: null,
              budget: 30000000,
              note: "혼자 만드는 타이쿤이라 1인 개발과 마일스톤 기반으로 잡았다.",
            },
          },
        ],
      },
    });
  });
  await openApp(page);
  await page.getByRole("button", { name: "계획", exact: true }).click();
  const ai = page.getByRole("region", { name: "한 줄 설명으로 채우기 (AI)" });
  await ai.getByLabel("프로젝트 한 줄 설명").fill("2D 타이쿤, 혼자, 예산 3천만 원, 18개월");
  await expect(ai.getByRole("button", { name: "AI로 채우기" })).toBeDisabled();
  await ai.getByLabel("Claude API 키").fill("sk-ant-test");
  await ai.getByRole("button", { name: "키 저장" }).click();
  await ai.getByRole("button", { name: "AI로 채우기" }).click();

  await expect(ai.getByRole("status")).toContainText("1인 개발과 마일스톤");
  expect(sent?.headers["x-api-key"]).toBe("sk-ant-test");
  expect(sent?.headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
  expect(sent?.body.model).toBe("claude-sonnet-5-5");
  await expect(page.getByLabel("조직도", { exact: true })).toHaveValue("solo");
  await expect(page.getByLabel("출시까지 (개월)")).toHaveValue("18");
  await expect(page.getByLabel("시작 월")).toHaveValue("2027-03");
  await expect(page.getByLabel("시작 자금")).toHaveValue("30,000,000");
  await expect(page.getByLabel("1인당 평균 월 인건비")).toHaveValue("");

  // The key is remembered in this browser.
  await page.reload();
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await expect(page.getByText("API 키 저장됨")).toBeVisible();
});

test("explains a rejected API key", async ({ page }) => {
  await page.route("https://api.anthropic.com/v1/messages", (route) =>
    route.fulfill({
      status: 401,
      json: { type: "error", error: { type: "authentication_error" } },
    }),
  );
  await openApp(page);
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByLabel("프로젝트 한 줄 설명").fill("타이쿤");
  await page.getByLabel("Claude API 키").fill("sk-ant-wrong");
  await page.getByRole("button", { name: "키 저장" }).click();
  await page.getByRole("button", { name: "AI로 채우기" }).click();
  await expect(page.getByRole("alert")).toContainText("API 키가 맞지 않아요");
});

test("exports the plan as tasks for Notion and Jira, and as a calendar", async ({ page }) => {
  await openApp(page);
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByRole("radio", { name: "수십 명 (중형)" }).check({ force: true });
  await expect(page.getByLabel("개발 방식")).toHaveValue("agile-stages");
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByRole("button", { name: "초안 만들기" }).click();

  const download = async (item: RegExp) => {
    const waiting = page.waitForEvent("download");
    await page.getByRole("button", { name: "내보내기" }).click();
    await page.getByRole("button", { name: item }).click();
    const file = await waiting;
    return { text: await readFile(await file.path(), "utf8") };
  };

  const notion = await download(/^Notion/);
  // Headless Chromium drops non-ASCII download names, so names are not checked here.
  const rows = notion.text.replace(/^﻿/, "").split("\n");
  expect(rows[0]).toBe("이름,종류,시작,끝,단계,역할,담당,상태,메모");
  expect(rows[1]).toMatch(/^컨셉,단계,2027-01-01,/);
  expect(notion.text).toContain("게이트 심사: 컨셉,게이트,");
  expect(notion.text).toMatch(/프리프로덕션 \(스프린트\) 1\/\d+,스프린트,/);

  const jira = await download(/^Jira/);
  expect(jira.text.replace(/^﻿/, "").split("\n")[0]).toBe(
    "Summary,Issue Type,Description,Start date,Due date,Labels,Status",
  );
  expect(jira.text).toMatch(/\n컨셉,Epic,/);

  const ics = await download(/^캘린더/);
  expect(ics.text).toContain("BEGIN:VCALENDAR");
  expect(ics.text).toContain("SUMMARY:컨셉");
  expect(ics.text).toContain("DTSTART;VALUE=DATE:20270101");
});

test("undoes plan edits, duplicates a plan, and compares the two", async ({ page }) => {
  await newSoloPlan(page);
  const production = page.getByLabel("프로덕션 마일스톤 기간(개월)");
  await page.waitForTimeout(700);
  await production.fill("6");
  await expect(page.getByText("2027.01 – 2028.02")).toBeVisible();
  await page.getByRole("button", { name: "↶ 실행 취소" }).click();
  await expect(production).toHaveValue("10");
  await page.getByRole("button", { name: "↷ 다시 실행" }).click();
  await expect(production).toHaveValue("6");

  await page.getByRole("button", { name: "사본 만들기" }).click();
  await expect(page.getByLabel("계획", { exact: true }).locator("option:checked")).toHaveText(
    "1인 타이쿤 (사본)",
  );
  await page.waitForTimeout(700);
  await page.getByLabel("프로덕션 마일스톤 기간(개월)").fill("12");
  await page.getByRole("button", { name: "비교", exact: true }).click();
  const compare = page.getByRole("region", { name: "계획 비교" });
  await expect(compare.getByRole("columnheader", { name: "1인 타이쿤 (사본)" })).toBeVisible();
  await expect(
    compare.getByRole("columnheader", { name: "1인 타이쿤", exact: true }),
  ).toBeVisible();
  const length = compare.getByRole("row").filter({ hasText: "기간" });
  await expect(length).toContainText("20개월");
  await expect(length).toContainText("14개월");
  await expect(compare.getByRole("img", { name: "두 계획의 월말 남은 자금" })).toBeVisible();
});

test("what if: moves levers, compares with the plan, and saves a copy", async ({ page }) => {
  // The example plan from the tour has salaries, tools and funding filled in.
  await page.goto("./");
  await page
    .getByRole("region", { name: "둘러보기" })
    .getByRole("button", { name: "예시 계획 열기" })
    .click();
  await page.getByRole("button", { name: "만약에", exact: true }).click();

  const result = page.getByRole("region", { name: "지금 계획과 비교" });
  const row = (name: string) => result.getByRole("row", { name: new RegExp(`^${name}`) });
  const before = await row("총지출").locator("td").first().textContent();
  // At rest the two columns agree, and there is nothing to save.
  await expect(row("총지출").locator("td").nth(1)).toHaveText(before ?? "");
  await expect(page.getByRole("button", { name: "사본으로 저장" })).toBeDisabled();

  await page.getByLabel("인건비").fill("1.5");
  await expect(page.getByText("150%")).toBeVisible();
  await expect(row("총지출").locator("td").nth(1)).not.toHaveText(before ?? "");
  await expect(row("총지출")).toContainText("나빠짐");

  await page.getByLabel("단계 기간").fill("0.5");
  await expect(row("끝나는 달")).toContainText("나아짐");
  await page.getByLabel("첫 달에 자금 더하기").fill("500000000");
  await expect(row("자금")).toContainText("남아요");

  await page.getByRole("button", { name: "사본으로 저장" }).click();
  await expect(page.getByRole("combobox", { name: "계획", exact: true })).toContainText(
    /\(만약에\)/,
  );
  // The copy opens; its own levers start at rest.
  await expect(page.getByRole("button", { name: "사본으로 저장" })).toBeDisabled();
});
