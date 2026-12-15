import { expect, type Page } from "@playwright/test";
import { CLOUD_URL } from "../playwright.config";

const USER = "00000000-0000-4000-8000-00000000a11c";
const TEAM = "00000000-0000-4000-8000-0000000007ea";

interface Row {
  team_id: string;
  kind: string;
  slug: string;
  content: unknown;
  version: number;
  deleted: boolean;
  updated_at: string;
}

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** An in-memory account server: GitHub sign-in, the personal team, and versioned documents. */
export function fakeCloud() {
  const docs = new Map<string, Row>();
  let down = false;
  const saves: string[] = [];
  const now = Math.floor(Date.now() / 1000);
  const session = {
    access_token: `${b64({ alg: "HS256" })}.${b64({ sub: USER, role: "authenticated", exp: now + 3600 })}.sig`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: "refresh",
    user: {
      id: USER,
      aud: "authenticated",
      role: "authenticated",
      email: "alice@example.com",
      app_metadata: { provider: "github" },
      user_metadata: { user_name: "alice" },
      created_at: new Date().toISOString(),
    },
  };

  const install = async (page: Page) => {
    // Live updates: accept the socket and stay quiet.
    await page.routeWebSocket(/\/realtime\/v1\//, () => {});
    await page.route(`${CLOUD_URL}/**`, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
      if (path === "/auth/v1/authorize") {
        // GitHub's sign-in page, approved at once: back to the app with a code.
        const back = new URL(url.searchParams.get("redirect_to") ?? "/");
        back.searchParams.set("code", "e2e-code");
        await route.fulfill({ status: 302, headers: { location: back.toString() } });
      } else if (path === "/auth/v1/token") {
        await route.fulfill({ json: session });
      } else if (path === "/auth/v1/user") {
        await route.fulfill({ json: session.user });
      } else if (path === "/auth/v1/logout") {
        await route.fulfill({ status: 204 });
      } else if (down) {
        await route.abort("connectionrefused");
      } else if (path === "/rest/v1/teams") {
        await route.fulfill({ json: [{ id: TEAM }] });
      } else if (path === "/rest/v1/documents") {
        await route.fulfill({ json: [...docs.values()] });
      } else if (path === "/rest/v1/rpc/save_document") {
        const body = request.postDataJSON();
        const key = `${body.doc_kind}/${body.doc_slug}`;
        const row = docs.get(key);
        if ((row?.version ?? null) !== body.expected_version) {
          await route.fulfill({ status: 400, json: { code: "P0001", message: "conflict" } });
          return;
        }
        const version = (row?.version ?? 0) + 1;
        docs.set(key, {
          team_id: TEAM,
          kind: body.doc_kind,
          slug: body.doc_slug,
          content: body.doc_content,
          version,
          deleted: false,
          updated_at: new Date().toISOString(),
        });
        saves.push(key);
        await route.fulfill({ json: version });
      } else {
        await route.fulfill({ status: 404, json: { message: `no ${path}` } });
      }
    });
  };
  return {
    docs,
    saves,
    install,
    setDown: (value: boolean) => {
      down = value;
    },
  };
}

export async function draftPlan(page: Page) {
  await page.getByRole("button", { name: "계획", exact: true }).click();
  await page.getByLabel("출시까지 (개월)").fill("12");
  await page.getByLabel("시작 월").fill("2027-01");
  await page.getByRole("button", { name: "초안 만들기" }).click();
}

export async function signIn(page: Page) {
  await page.getByRole("button", { name: "동기화" }).click();
  const account = page.getByRole("region", { name: "계정으로 동기화" });
  await account.getByRole("button", { name: "GitHub로 로그인" }).click();
  // The sign-in round trip reloads the app.
  await page.getByRole("button", { name: "동기화" }).click();
  await expect(account.getByRole("status")).toContainText("마지막 동기화");
  return account;
}
