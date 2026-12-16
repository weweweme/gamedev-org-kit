import { useEffect, useRef, useState } from "react";
import { currentTeam, useCloud } from "../cloud/cloudStore";
import { useT } from "../i18n";
import { connect, disconnect, runSync, useSync } from "../sync/syncStore";
import { activeTeam } from "../workspace";
import { AlertsButton } from "./AlertsButton";
import { CloudSection } from "./CloudSection";
import { since } from "./since";
import { Viewers } from "./Viewers";

const TOKEN_URL =
  "https://github.com/settings/tokens/new?scopes=gist&description=gamedev-org-kit%20sync";

/** Header button for syncing: an account (when the build has a server) and a private GitHub Gist. */
export function SyncButton() {
  const { t } = useT();
  const sync = useSync();
  const cloud = useCloud();
  // An invite link opened while signed out: show how to join right away.
  const [open, setOpen] = useState(() => Boolean(useCloud.getState().pendingInvite));
  useEffect(() => {
    if (cloud.pendingInvite && !cloud.user && cloud.status === "signed-out") setOpen(true);
  }, [cloud.pendingInvite, cloud.user, cloud.status]);
  const team = activeTeam ? currentTeam(cloud) : undefined;
  const [token, setToken] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  // The account, when signed in, is the main way to sync; otherwise the gist.
  const status = cloud.user
    ? cloud.status === "signed-out" || cloud.status === "off"
      ? "off"
      : cloud.status
    : sync.status;
  const dot =
    status === "off"
      ? "bg-slate-300"
      : status === "error"
        ? "bg-red-500"
        : status === "syncing"
          ? "animate-pulse bg-amber-400"
          : "bg-emerald-500";

  return (
    <div className="flex items-center gap-2">
      <Viewers />
      <AlertsButton />
      <div className="relative" ref={ref}>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-sm text-slate-600 hover:bg-slate-100"
        >
          <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />
          {t("sync.button")}
          {team ? (
            <span className="max-w-32 truncate rounded bg-indigo-50 px-1.5 text-xs text-indigo-700">
              {team.name}
            </span>
          ) : null}
        </button>
        {open ? (
          <section
            aria-label={t("sync.button")}
            className="fixed inset-x-2 bottom-2 z-30 max-h-[75vh] sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:mt-1 sm:w-96 space-y-3 overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 text-sm shadow-lg"
          >
            <CloudSection />
            {cloud.status !== "off" && !activeTeam ? <hr className="border-slate-200" /> : null}
            {/* The gist holds the user's own documents, never a team's. */}
            {activeTeam ? null : (
              <details
                open={cloud.status === "off" || sync.status !== "off"}
                className="group space-y-3"
              >
                <summary className="cursor-pointer font-semibold text-slate-900 group-open:mb-3">
                  {t("sync.title")}
                </summary>
                <div className="space-y-3">
                  {sync.status === "off" ? (
                    <>
                      <p className="leading-relaxed text-slate-600">{t("sync.explain")}</p>
                      <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-600">
                        <li>
                          <a
                            href={TOKEN_URL}
                            target="_blank"
                            rel="noreferrer"
                            className="text-indigo-700 underline"
                          >
                            {t("sync.step1")}
                          </a>
                        </li>
                        <li>{t("sync.step2")}</li>
                      </ol>
                      <div className="flex gap-2">
                        <input
                          type="password"
                          autoComplete="off"
                          aria-label={t("sync.token")}
                          placeholder="ghp_… / github_pat_…"
                          value={token}
                          onChange={(e) => setToken(e.target.value.trim())}
                          className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm"
                        />
                        <button
                          type="button"
                          disabled={!token}
                          onClick={() => {
                            void connect(token);
                            setToken("");
                          }}
                          className="rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
                        >
                          {t("sync.connect")}
                        </button>
                      </div>
                      <p className="text-xs text-slate-500">{t("sync.privacy")}</p>
                    </>
                  ) : (
                    <>
                      <p role="status" className="text-slate-700">
                        {sync.status === "syncing"
                          ? t("sync.syncing")
                          : sync.status === "error"
                            ? t(`sync.errors.${sync.error ?? "other"}`)
                            : sync.lastSync
                              ? t("sync.last", { when: since(sync.lastSync, t) })
                              : t("sync.ready")}
                      </p>
                      {sync.summary && sync.status === "idle" ? (
                        <p className="text-xs text-slate-500">
                          {t("sync.summary", { ...sync.summary })}
                        </p>
                      ) : null}
                      {sync.summary?.conflicts ? (
                        <p className="rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
                          {t("sync.conflicts", { count: sync.summary.conflicts })}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={sync.status === "syncing"}
                          onClick={() => void runSync()}
                          className="rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
                        >
                          {t("sync.now")}
                        </button>
                        {sync.gistUrl ? (
                          <a
                            href={sync.gistUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-md border border-slate-200 px-3 py-1 text-sm text-slate-700 hover:bg-slate-100"
                          >
                            {t("sync.openGist")}
                          </a>
                        ) : null}
                        <button
                          type="button"
                          onClick={disconnect}
                          className="ml-auto rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
                        >
                          {t("sync.disconnect")}
                        </button>
                      </div>
                      <p className="text-xs text-slate-500">{t("sync.auto")}</p>
                    </>
                  )}
                </div>
              </details>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}
