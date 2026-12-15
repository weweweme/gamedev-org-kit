import { runCloudSync, signIn, signOut, useCloud } from "../cloud/cloudStore";
import { useT } from "../i18n";
import { since } from "./since";

/** The account part of the sync panel: sign in with GitHub, then sync with the account server. */
export function CloudSection() {
  const { t } = useT();
  const cloud = useCloud();
  if (cloud.status === "off") return null;

  if (!cloud.user) {
    return (
      <section aria-label={t("cloud.title")} className="space-y-2">
        <h3 className="font-semibold text-slate-900">{t("cloud.title")}</h3>
        <p className="leading-relaxed text-slate-600">{t("cloud.explain")}</p>
        <button
          type="button"
          onClick={() => void signIn()}
          className="rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white hover:bg-slate-700"
        >
          {t("cloud.signIn")}
        </button>
        <p className="text-xs text-slate-500">{t("cloud.localFirst")}</p>
      </section>
    );
  }

  return (
    <section aria-label={t("cloud.title")} className="space-y-2">
      <div className="flex items-center gap-2">
        <h3 className="font-semibold text-slate-900">{t("cloud.title")}</h3>
        <span className="ml-auto truncate text-xs text-slate-500">
          {t("cloud.signedInAs", { name: cloud.user.name })}
        </span>
      </div>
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
    </section>
  );
}
