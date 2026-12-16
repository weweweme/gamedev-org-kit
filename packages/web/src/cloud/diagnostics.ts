import { cloudClient } from "./client";
import { type CloudState, currentTeam, useCloud } from "./cloudStore";
import { cloudConfigured, cloudKey, cloudProviders, cloudUrl } from "./config";

/**
 * The server check: goes through what the account server needs, from this browser, so a setup
 * problem shows up as one named step with what to do about it rather than as a feature that
 * quietly does nothing. Each check says ok, warn (works, but something is off), fail, or skip
 * (cannot be checked yet, for example before signing in).
 */

export type CheckId =
  | "config"
  | "reach"
  | "providers"
  | "signedIn"
  | "migrations"
  | "team"
  | "realtime"
  | "liveLinks"
  | "webhooks";
export type CheckState = "ok" | "warn" | "fail" | "skip";

export interface CheckResult {
  id: CheckId;
  state: CheckState;
  /** Which message to show, under diagnostics.<id>.<reason>. */
  reason: string;
  values?: Record<string, string | number>;
}

interface ServerInfo {
  migrations: string[] | null;
  pg_net: boolean;
  pg_cron: boolean;
  webhook_job: boolean;
  last_run: { status: string; at: string } | null;
}

const TIMEOUT = 8_000;

async function timed<T>(work: Promise<T>, ms = TIMEOUT): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function runChecks(
  onProgress: (results: CheckResult[]) => void = () => undefined,
): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  const add = (result: CheckResult) => {
    results.push(result);
    onProgress([...results]);
  };
  const skipRest = (ids: CheckId[], reason: string) => {
    for (const id of ids) add({ id, state: "skip", reason });
  };

  if (!cloudConfigured) {
    add({ id: "config", state: "fail", reason: "missing" });
    skipRest(
      ["reach", "providers", "signedIn", "migrations", "team", "realtime", "liveLinks", "webhooks"],
      "noConfig",
    );
    return results;
  }
  add({ id: "config", state: "ok", reason: "ok", values: { host: new URL(cloudUrl).host } });

  const headers = { apikey: cloudKey };
  try {
    const res = await timed(fetch(`${cloudUrl}/auth/v1/health`, { headers }));
    if (!res.ok) throw new Error(String(res.status));
    add({ id: "reach", state: "ok", reason: "ok" });
  } catch (error) {
    const status = Number((error as Error).message);
    add({
      id: "reach",
      state: "fail",
      reason: Number.isFinite(status) ? "status" : "unreachable",
      values: { status: Number.isFinite(status) ? status : 0 },
    });
    skipRest(
      ["providers", "signedIn", "migrations", "team", "realtime", "liveLinks", "webhooks"],
      "noServer",
    );
    return results;
  }

  try {
    const res = await timed(fetch(`${cloudUrl}/auth/v1/settings`, { headers }));
    const settings = (await res.json()) as { external?: Record<string, boolean> };
    const on = (name: string) => Boolean(settings.external?.[name]);
    const missing = cloudProviders.filter((name) => !on(name));
    const hidden = (["github", "google"] as const).filter(
      (name) => on(name) && !cloudProviders.includes(name),
    );
    if (missing.length)
      add({ id: "providers", state: "fail", reason: "off", values: { names: missing.join(", ") } });
    else if (hidden.length)
      add({
        id: "providers",
        state: "warn",
        reason: "hidden",
        values: { names: hidden.join(", ") },
      });
    else
      add({
        id: "providers",
        state: "ok",
        reason: "ok",
        values: { names: cloudProviders.join(", ") },
      });
  } catch {
    add({ id: "providers", state: "warn", reason: "unknown" });
  }

  // Public links work without signing in.
  const client = await cloudClient();
  try {
    const { error } = await timed(
      Promise.resolve(client.rpc("shared_document", { share_token: "server-check" })),
    );
    add(
      error
        ? { id: "liveLinks", state: "fail", reason: "error", values: { message: error.message } }
        : { id: "liveLinks", state: "ok", reason: "ok" },
    );
  } catch {
    add({ id: "liveLinks", state: "fail", reason: "error", values: { message: "timeout" } });
  }

  const state: CloudState = useCloud.getState();
  if (!state.user) {
    add({ id: "signedIn", state: "skip", reason: "signedOut" });
    skipRest(["migrations", "team", "realtime", "webhooks"], "signedOut");
    return order(results);
  }
  add({ id: "signedIn", state: "ok", reason: "ok", values: { name: state.user.name } });

  let info: ServerInfo | undefined;
  try {
    const { data, error } = await timed(Promise.resolve(client.rpc("server_info")));
    if (error) throw error;
    info = data as ServerInfo;
  } catch {
    info = undefined;
  }
  const expected = __MIGRATIONS__;
  if (!info) {
    // server_info itself comes with a migration: without it, migrations are behind.
    add({ id: "migrations", state: "fail", reason: "behind", values: { list: "server_info" } });
  } else if (!info.migrations) {
    add({ id: "migrations", state: "warn", reason: "unknown" });
  } else {
    const have = new Set(info.migrations);
    const missing = expected.filter((version) => !have.has(version));
    add(
      missing.length
        ? {
            id: "migrations",
            state: "fail",
            reason: "behind",
            values: { list: missing.join(", ") },
          }
        : { id: "migrations", state: "ok", reason: "ok", values: { count: expected.length } },
    );
  }

  const team = currentTeam(state);
  add(
    team
      ? { id: "team", state: "ok", reason: "ok", values: { role: team.role } }
      : { id: "team", state: "fail", reason: "none" },
  );

  add(await checkRealtime());

  if (!info) add({ id: "webhooks", state: "skip", reason: "noInfo" });
  else if (!info.pg_net || !info.pg_cron)
    add({ id: "webhooks", state: "fail", reason: "extensions" });
  else if (!info.webhook_job) add({ id: "webhooks", state: "fail", reason: "noJob" });
  else if (info.last_run?.status === "failed")
    add({ id: "webhooks", state: "warn", reason: "lastFailed", values: { at: info.last_run.at } });
  else
    add({
      id: "webhooks",
      state: "ok",
      reason: info.last_run ? "ok" : "notRunYet",
      values: { at: info.last_run?.at ?? "" },
    });

  return order(results);
}

async function checkRealtime(): Promise<CheckResult> {
  const client = await cloudClient();
  const channel = client.channel(`server-check:${Math.random().toString(36).slice(2)}`);
  try {
    const status = await timed(
      new Promise<string>((resolve) => {
        channel.subscribe((s) => {
          if (s !== "SUBSCRIBED" && s !== "CHANNEL_ERROR" && s !== "TIMED_OUT") return;
          resolve(s);
        });
      }),
    );
    return status === "SUBSCRIBED"
      ? { id: "realtime", state: "ok", reason: "ok" }
      : { id: "realtime", state: "fail", reason: "failed" };
  } catch {
    return { id: "realtime", state: "fail", reason: "failed" };
  } finally {
    void client.removeChannel(channel);
  }
}

const ORDER: CheckId[] = [
  "config",
  "reach",
  "providers",
  "liveLinks",
  "signedIn",
  "migrations",
  "team",
  "realtime",
  "webhooks",
];
const order = (results: CheckResult[]) =>
  [...results].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));

/** The results as plain text, to paste into an issue or a chat. */
export function checksText(
  results: CheckResult[],
  text: (result: CheckResult) => string,
  title: (id: CheckId) => string,
): string {
  const mark = { ok: "✓", warn: "!", fail: "✗", skip: "–" } as const;
  return results.map((r) => `${mark[r.state]} ${title(r.id)}: ${text(r)}`).join("\n");
}
