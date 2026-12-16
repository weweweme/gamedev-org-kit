import { useCallback, useEffect, useState } from "react";
import {
  addWebhook,
  listWebhooks,
  maskWebhook,
  removeWebhook,
  type Team,
  testWebhook,
  updateWebhook,
  type Webhook,
  webhookKind,
} from "../cloud/cloudStore";
import { useT } from "../i18n";
import { Dialog } from "./Dialog";

/** Slack and Discord: where the server sends the team's weekly summary and new alerts. */
export function WebhooksDialog({ team, onClose }: { team: Team; onClose: () => void }) {
  const { t, lang } = useT();
  const [hooks, setHooks] = useState<Webhook[] | undefined>();
  const [url, setUrl] = useState("");
  const [hookLang, setHookLang] = useState<"ko" | "en">(lang);
  const [failed, setFailed] = useState(false);
  const [tested, setTested] = useState<Record<string, "sending" | "ok" | "failed" | "waiting">>({});
  const kind = webhookKind(url.trim());

  const refresh = useCallback(async () => {
    try {
      setHooks(await listWebhooks(team.id));
    } catch {
      setFailed(true);
    }
  }, [team.id]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const act = async (run: () => Promise<void>) => {
    setFailed(false);
    try {
      await run();
      await refresh();
    } catch {
      setFailed(true);
    }
  };
  // Shown at once, then confirmed by the list read back from the server.
  const change = (id: string, patch: { weekly?: boolean; alerts?: boolean }) => {
    setHooks((all) => all?.map((hook) => (hook.id === id ? { ...hook, ...patch } : hook)));
    void act(() => updateWebhook(id, patch));
  };
  const test = async (id: string) => {
    setTested((all) => ({ ...all, [id]: "sending" }));
    try {
      const result = await testWebhook(team.id, id);
      setTested((all) => ({ ...all, [id]: result }));
    } catch {
      setTested((all) => ({ ...all, [id]: "failed" }));
    }
  };

  return (
    <Dialog
      title={t("webhooks.title", { name: team.personal ? t("teams.own") : team.name })}
      onClose={onClose}
    >
      <p className="text-xs text-slate-500">{t("webhooks.explain")}</p>

      <form
        aria-label={t("webhooks.new")}
        className="space-y-2 rounded-md bg-slate-50 p-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!kind) return;
          void act(async () => {
            await addWebhook(team.id, url.trim(), hookLang);
            setUrl("");
          });
        }}
      >
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-600">{t("webhooks.url")}</span>
          <input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://hooks.slack.com/services/…"
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
          />
        </label>
        <p className="text-xs text-slate-500">
          {url.trim()
            ? kind
              ? t(`webhooks.kind.${kind}`)
              : t("webhooks.badUrl")
            : t("webhooks.where")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-slate-700">
            {t("webhooks.lang")}
            <select
              value={hookLang}
              onChange={(event) => setHookLang(event.target.value as "ko" | "en")}
              className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5"
            >
              <option value="ko">한국어</option>
              <option value="en">English</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={!kind}
            className="rounded-md bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-700 disabled:opacity-40"
          >
            {t("webhooks.add")}
          </button>
        </div>
      </form>

      <section aria-label={t("webhooks.list")} className="space-y-2">
        {hooks?.length === 0 ? (
          <p className="text-xs text-slate-500">{t("webhooks.none")}</p>
        ) : null}
        {hooks?.map((hook) => (
          <div key={hook.id} className="space-y-1.5 rounded-md border border-slate-200 p-2.5">
            <div className="flex items-center gap-2">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium">
                {t(`webhooks.kind.${hook.kind}`)}
              </span>
              <code className="min-w-0 flex-1 truncate text-xs text-slate-600">
                {maskWebhook(hook.url)}
              </code>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={hook.weekly}
                  onChange={(e) => change(hook.id, { weekly: e.target.checked })}
                />
                {t("webhooks.weekly")}
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={hook.alerts}
                  onChange={(e) => change(hook.id, { alerts: e.target.checked })}
                />
                {t("webhooks.alerts")}
              </label>
              <span className="text-slate-500">
                {t("webhooks.schedule", { zone: hook.timeZone })} ·{" "}
                {hook.lang === "en" ? "English" : "한국어"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                disabled={tested[hook.id] === "sending"}
                onClick={() => void test(hook.id)}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100 disabled:opacity-40"
              >
                {t("webhooks.test")}
              </button>
              <button
                type="button"
                onClick={() => void act(() => removeWebhook(hook.id))}
                className="rounded-md px-2 py-1 text-red-700 hover:bg-red-50"
              >
                {t("webhooks.remove")}
              </button>
              {tested[hook.id] ? (
                <span
                  role="status"
                  className={tested[hook.id] === "failed" ? "text-red-700" : "text-slate-600"}
                >
                  {t(`webhooks.tested.${tested[hook.id]}`)}
                </span>
              ) : null}
            </div>
          </div>
        ))}
      </section>
      {failed ? <p className="text-xs text-red-700">{t("cloud.errors.other")}</p> : null}
    </Dialog>
  );
}
