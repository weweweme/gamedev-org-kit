import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against the production build (`vite preview`).
 * Locally, set CHROME_PATH to use an installed Chrome instead of Playwright's download.
 */
const PORT = 4173;
export const CLOUD_URL = "https://e2e.supabase.test";

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "ko-KR",
    viewport: { width: 1600, height: 1000 },
    // The offline service worker is tested on its own (pwa.e2e.ts); elsewhere its toast would get in the way.
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1600, height: 1000 },
        ...(process.env.CHROME_PATH
          ? { launchOptions: { executablePath: process.env.CHROME_PATH } }
          : {}),
      },
    },
  ],
  webServer: {
    command: `pnpm build && pnpm preview --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // A fake account server address, so the account UI is built in; cloud.e2e.ts answers for it.
    env: {
      VITE_SUPABASE_URL: CLOUD_URL,
      VITE_SUPABASE_ANON_KEY: "e2e-public-key",
      VITE_AUTH_PROVIDERS: "github,google",
    },
  },
});
