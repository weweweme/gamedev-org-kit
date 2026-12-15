import { expect, type Page, test } from "@playwright/test";
import { openApp } from "./helpers";

/** An in-memory GitHub Gist API that every page in the test shares. */
function fakeGitHub() {
  const gists = new Map<string, { description: string; files: Record<string, string> }>();
  const requests: string[] = [];
  const install = async (page: Page) => {
    await page.route("https://api.github.com/**", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      requests.push(`${request.method()} ${url.pathname}`);
      if (request.headers().authorization !== "Bearer ghp_test") {
        await route.fulfill({ status: 401, json: { message: "Bad credentials" } });
        return;
      }
      const view = (id: string) => {
        const gist = gists.get(id);
        return gist
          ? {
              id,
              html_url: `https://gist.github.com/${id}`,
              description: gist.description,
              files: Object.fromEntries(
                Object.entries(gist.files).map(([name, content]) => [
                  name,
                  { content, truncated: false },
                ]),
              ),
            }
          : undefined;
      };
      if (url.pathname === "/gists" && request.method() === "GET") {
        await route.fulfill({ json: [...gists.keys()].map(view) });
      } else if (url.pathname === "/gists" && request.method() === "POST") {
        const body = request.postDataJSON();
        const id = `g${gists.size + 1}`;
        gists.set(id, {
          description: body.description,
          files: Object.fromEntries(
            Object.entries(body.files as Record<string, { content: string }>).map(([n, f]) => [
              n,
              f.content,
            ]),
          ),
        });
        await route.fulfill({ status: 201, json: view(id) });
      } else {
        const id = url.pathname.split("/")[2] ?? "";
        const gist = gists.get(id);
        if (!gist) {
          await route.fulfill({ status: 404, json: { message: "Not Found" } });
        } else if (request.method() === "PATCH") {
          const body = request.postDataJSON();
          for (const [name, file] of Object.entries(
            body.files as Record<string, { content: string } | null>,
          )) {
            if (file === null) delete gist.files[name];
            else gist.files[name] = file.content;
          }
          await route.fulfill({ json: view(id) });
        } else {
          await route.fulfill({ json: view(id) });
        }
      }
    });
  };
  return { gists, requests, install };
}

async function connect(page: Page) {
  await page.getByRole("button", { name: "동기화" }).click();
  const panel = page.getByRole("region", { name: "동기화", exact: true });
  // With an account server in the build, the gist part starts folded under the account part.
  if (!(await panel.getByLabel("GitHub 토큰").isVisible()))
    await panel.getByText("기기 간 동기화 (GitHub Gist)").click();
  await panel.getByLabel("GitHub 토큰").fill("ghp_test");
  await panel.getByRole("button", { name: "연결" }).click();
  await expect(panel.getByRole("status")).toContainText("마지막 동기화");
  return panel;
}

async function draftPlan(page: Page, months: string) {
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByLabel("출시까지 (개월)").fill(months);
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByRole("button", { name: "초안 만들기" }).click();
}

test("syncs a plan to a private gist and opens it on another device", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const github = fakeGitHub();
  await github.install(page);
  await openApp(page);
  await draftPlan(page, "18");
  await connect(page);

  const [gist] = [...github.gists.values()];
  expect(gist?.description).toBe("gamedev-org-kit sync");
  expect(Object.keys(gist?.files ?? {})).toEqual(
    expect.arrayContaining(["gamedev-org-kit.json", "plan--my-plan.json"]),
  );

  // Another device with the same token finds the gist and gets the plan.
  const context = await browser.newContext({
    locale: "ko-KR",
    viewport: { width: 1600, height: 1000 },
  });
  const other = await context.newPage();
  await github.install(other);
  await openApp(other);
  const panel = await connect(other);
  await expect(panel).toContainText("받음 1");
  await other.keyboard.press("Escape");
  await other.getByRole("button", { name: "계획", exact: true }).click();
  await expect(other.getByLabel("계획", { exact: true }).locator("option:checked")).toHaveText(
    "1인 개발 (1명 + 외주) · 마일스톤 기반",
  );

  // An edit there comes back here on the next sync.
  await other.getByLabel("계획 이름").fill("다른 기기에서 고친 계획");
  await other.getByRole("button", { name: "동기화" }).click();
  await other.getByRole("button", { name: "지금 동기화" }).click();
  const otherPanel = other.getByRole("region", { name: "동기화", exact: true });
  await expect(otherPanel).toContainText("올림 1");

  await page.getByRole("button", { name: "지금 동기화" }).click();
  await expect(page.getByRole("region", { name: "동기화", exact: true })).toContainText("받음 1");
  await expect(page.getByLabel("계획", { exact: true }).locator("option:checked")).toHaveText(
    "다른 기기에서 고친 계획",
  );
  expect(github.gists.size).toBe(1);
  await context.close();
});

test("explains a rejected token", async ({ page }) => {
  const github = fakeGitHub();
  await github.install(page);
  await openApp(page);
  await page.getByRole("button", { name: "동기화" }).click();
  await page.getByText("기기 간 동기화 (GitHub Gist)").click();
  await page.getByLabel("GitHub 토큰").fill("ghp_wrong");
  await page.getByRole("button", { name: "연결" }).click();
  await expect(page.getByRole("status")).toContainText("토큰이 맞지 않거나");
});
