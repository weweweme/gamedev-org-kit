import { useState } from "react";
import {
  createTeam,
  currentTeam,
  dismissInviteError,
  openWorkspace,
  runCloudSync,
  signIn,
  signOut,
  useCloud,
} from "../cloud/cloudStore";
import { cloudProviders } from "../cloud/config";
import { useT } from "../i18n";
import { activeTeam } from "../workspace";
import { HistoryDialog } from "./HistoryDialog";
import { ImportOwnDialog } from "./ImportOwnDialog";
import { ServerCheckLink } from "./ServerCheckDialog";
import { ShareLinksDialog } from "./ShareLinksDialog";
import { since } from "./since";
import { TeamDialog } from "./TeamDialog";
import { WebhooksDialog } from "./WebhooksDialog";

/** The account part of the sync panel: sign in with GitHub, then sync with the account server. */
export function CloudSection() {
  const { t } = useT();
  const cloud = useCloud();
  if (cloud.status === "off") return null;

  if (!cloud.user) {
    return (
      <section aria-label={t("cloud.title")} className="space-y-2">
        <h3 className="font-semibold text-slate-900">{t("cloud.title")}</h3>
        {cloud.pendingInvite ? (
          <p className="rounded-md bg-indigo-50 px-2.5 py-2 text-indigo-900">
            {t("teams.invitedSignIn")}
          </p>
        ) : (
          <p className="leading-relaxed text-slate-600">{t("cloud.explain")}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {cloudProviders.map((provider) => (
            <button
              key={provider}
              type="button"
              onClick={() => void signIn(provider)}
              className="rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white hover:bg-slate-700"
            >
              {t(`cloud.signInWith.${provider}`)}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">{t("cloud.localFirst")}</p>
        <ServerCheckLink />
      </section>
    );
  }

  const team = currentTeam(cloud);
  return (
    <section aria-label={t("cloud.title")} className="space-y-2">
      {cloud.inviteError ? (
        <p className="flex items-start gap-2 rounded-md bg-red-50 px-2.5 py-2 text-xs text-red-800">
          <span className="flex-1">{t("teams.inviteInvalid")}</span>
          <button type="button" onClick={dismissInviteError} className="underline">
            {t("teams.dismiss")}
          </button>
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <h3 className="font-semibold text-slate-900">{t("cloud.title")}</h3>
        <span className="ml-auto truncate text-xs text-slate-500">
          {t("cloud.signedInAs", { name: cloud.user.name })}
        </span>
      </div>
      <Workspaces />
      {team?.role === "viewer" ? (
        <p className="rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
          {t("teams.viewerNotice")}
        </p>
      ) : null}
      <p role="status" className="text-slate-700">
        {cloud.status === "syncing"
          ? t("sync.syncing")
          : cloud.status === "error"
            ? t(`cloud.errors.${cloud.error ?? "other"}`)
            : cloud.lastSync
              ? t("sync.last", { when: since(cloud.lastSync, t) })
              : t("sync.ready")}
      </p>
      {cloud.summary && cloud.status === "idle" ? (
        <p className="text-xs text-slate-500">{t("sync.summary", { ...cloud.summary })}</p>
      ) : null}
      {cloud.summary?.conflicts ? (
        <p className="rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
          {t("sync.conflicts", { count: cloud.summary.conflicts })}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={cloud.status === "syncing"}
          onClick={() => void runCloudSync()}
          className="rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
        >
          {t("sync.now")}
        </button>
        <button
          type="button"
          onClick={() => void signOut()}
          className="ml-auto rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
        >
          {t("cloud.signOut")}
        </button>
      </div>
      <p className="text-xs text-slate-500">{t("cloud.auto")}</p>
      <ServerCheckLink />
    </section>
  );
}

/** Which workspace is open (own or a team's), switching, and creating or managing a team. */
function Workspaces() {
  const { t } = useT();
  const cloud = useCloud();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [dialog, setDialog] = useState<
    "team" | "history" | "import" | "share" | "webhooks" | undefined
  >();
  const team = currentTeam(cloud);
  if (!cloud.teams.length) return null;

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    setFailed(false);
    try {
      await createTeam(name.trim());
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-md bg-slate-50 p-2.5">
      <label className="flex items-center gap-2">
        <span className="shrink-0 text-xs font-medium text-slate-600">{t("teams.workspace")}</span>
        <select
          value={activeTeam ?? ""}
          onChange={(event) => void openWorkspace(event.target.value || undefined)}
          className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
        >
          {cloud.teams.map((item) =>
            item.personal ? (
              <option key={item.id} value="">
                {t("teams.own")}
              </option>
            ) : (
              <option key={item.id} value={item.id}>
                {item.name} · {t(`teams.roles.${item.role}`)}
              </option>
            ),
          )}
        </select>
      </label>
      <div className="flex flex-wrap gap-2 text-xs">
        {team && !team.personal ? (
          <button
            type="button"
            onClick={() => setDialog("team")}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
          >
            {t("teams.manage")}
          </button>
        ) : null}
        {team ? (
          <button
            type="button"
            onClick={() => setDialog("history")}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
          >
            {t("history.open")}
          </button>
        ) : null}
        {team && team.role !== "viewer" ? (
          <button
            type="button"
            onClick={() => setDialog("share")}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
          >
            {t("liveShare.open")}
          </button>
        ) : null}
        {team?.role === "owner" ? (
          <button
            type="button"
            onClick={() => setDialog("webhooks")}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
          >
            {t("webhooks.open")}
          </button>
        ) : null}
        {team && !team.personal && team.role !== "viewer" ? (
          <button
            type="button"
            onClick={() => setDialog("import")}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 hover:bg-slate-100"
          >
            {t("importOwn.open")}
          </button>
        ) : null}
        <button
          type="button"
          aria-expanded={creating}
          onClick={() => setCreating(!creating)}
          className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-200"
        >
          {t("teams.create")}
        </button>
      </div>
      {creating ? (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <input
            aria-label={t("teams.name")}
            placeholder={t("teams.namePlaceholder")}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm"
          />
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white disabled:opacity-40"
          >
            {t("teams.createSubmit")}
          </button>
        </form>
      ) : null}
      {failed ? <p className="text-xs text-red-700">{t("cloud.errors.other")}</p> : null}
      {creating ? <p className="text-xs text-slate-500">{t("teams.createHint")}</p> : null}
      {dialog === "team" && team ? (
        <TeamDialog team={team} onClose={() => setDialog(undefined)} />
      ) : null}
      {dialog === "history" && team ? (
        <HistoryDialog team={team} onClose={() => setDialog(undefined)} />
      ) : null}
      {dialog === "share" && team ? (
        <ShareLinksDialog team={team} onClose={() => setDialog(undefined)} />
      ) : null}
      {dialog === "webhooks" && team ? (
        <WebhooksDialog team={team} onClose={() => setDialog(undefined)} />
      ) : null}
      {dialog === "import" && team ? (
        <ImportOwnDialog team={team.name} onClose={() => setDialog(undefined)} />
      ) : null}
    </div>
  );
}
