import { expect, test } from "@playwright/test";
import { draftPlan, fakeCloud, signIn } from "./fakeCloud";
import { openApp } from "./helpers";

test.describe("account sync", () => {
  test("signs in with GitHub, uploads, and brings in another device's edit", async ({ page }) => {
    const cloud = fakeCloud();
    await cloud.install(page);
    await openApp(page);
    await draftPlan(page);
    const account = await signIn(page);
    await expect(account).toContainText("alice");
    await expect(page).not.toHaveURL(/code=/);

    // This browser's documents went up to the personal team.
    expect(cloud.docs.size).toBeGreaterThan(0);
    const plan = [...cloud.docs.values()].find((row) => row.kind === "plan");
    expect(plan).toBeDefined();
    if (!plan) return;

    // Another device renames the plan on the server; this one picks it up.
    const content = plan.content as { name: Record<string, string> };
    plan.content = { ...content, name: { ...content.name, ko: "다른 기기에서 고친 계획" } };
    plan.version += 1;
    plan.updated_at = new Date().toISOString();
    await account.getByRole("button", { name: "지금 동기화" }).click();
    await expect(account).toContainText("받음 1");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "계획", exact: true }).click();
    await expect(page.getByLabel("계획", { exact: true }).locator("option:checked")).toHaveText(
      "다른 기기에서 고친 계획",
    );

    // An edit here goes up a few seconds later, against the version it was based on.
    cloud.saves.length = 0;
    await page.getByLabel("계획 이름").fill("이 기기에서 고친 계획");
    await expect.poll(() => cloud.saves, { timeout: 10_000 }).toContain(`plan/${plan.slug}`);
    expect(cloud.docs.get(`plan/${plan.slug}`)?.version).toBe(3);
  });

  test("keeps working in this browser while the server is out of reach", async ({ page }) => {
    test.setTimeout(60_000);
    const cloud = fakeCloud();
    await cloud.install(page);
    await openApp(page);
    await draftPlan(page);
    const account = await signIn(page);

    cloud.setDown(true);
    await account.getByRole("button", { name: "지금 동기화" }).click();
    // The client retries a few times (about 7 seconds) before giving up.
    await expect(account.getByRole("status")).toContainText("서버에 연결하지 못했어요", {
      timeout: 20_000,
    });

    await page.getByRole("button", { name: "계획", exact: true }).click();
    await page.getByLabel("계획 이름").fill("오프라인에서 고친 계획");
    await page.waitForTimeout(800); // the autosave pause
    await page.reload();
    await page.getByRole("button", { name: "계획", exact: true }).click();
    await expect(page.getByLabel("계획 이름")).toHaveValue("오프라인에서 고친 계획");

    cloud.setDown(false);
    await page.getByRole("button", { name: "동기화" }).click();
    await account.getByRole("button", { name: "지금 동기화" }).click();
    await expect(account.getByRole("status")).toContainText("마지막 동기화");
    const plan = [...cloud.docs.values()].find((row) => row.kind === "plan");
    expect((plan?.content as { name: Record<string, string> } | undefined)?.name.ko).toBe(
      "오프라인에서 고친 계획",
    );

    await account.getByRole("button", { name: "로그아웃" }).click();
    await expect(account.getByRole("button", { name: "GitHub로 로그인" })).toBeVisible();
  });

  test("signs in with Google too when the build turns it on", async ({ page }) => {
    const cloud = fakeCloud();
    await cloud.install(page);
    await openApp(page);
    await page.getByRole("button", { name: "동기화" }).click();
    const account = page.getByRole("region", { name: "계정으로 동기화" });
    await expect(account.getByRole("button", { name: "GitHub로 로그인" })).toBeVisible();
    await account.getByRole("button", { name: "Google로 로그인" }).click();
    await page.waitForURL(/[?&]code=/);
    await expect(page).not.toHaveURL(/code=/);
    expect(cloud.providers).toEqual(["google"]);
    await page.getByRole("button", { name: "동기화" }).click();
    await expect(account.getByRole("status")).toContainText("마지막 동기화");
  });
});
