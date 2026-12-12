import { expect, test } from "@playwright/test";
import { chartSelect, node, openApp } from "./helpers";

test.use({ serviceWorkers: "allow" });

test("is installable: manifest with icons and a standalone display", async ({ page, request }) => {
  await openApp(page);
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBeTruthy();
  const manifest = await (await request.get(href ?? "")).json();
  expect(manifest).toMatchObject({ display: "standalone", start_url: "/" });
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(
    expect.arrayContaining(["192x192", "512x512"]),
  );
});

test("opens without a network once loaded", async ({ page, context }) => {
  await openApp(page);
  await expect(page.getByRole("status")).toContainText("인터넷 없이도");
  await page.getByRole("button", { name: "닫기" }).click();

  await context.setOffline(true);
  await page.reload();
  await expect(chartSelect(page)).toHaveValue("standard");
  await expect(node(page, "기획팀")).toBeVisible();
});
