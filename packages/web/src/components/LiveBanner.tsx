import { useT } from "../i18n";
import { useLive } from "../live";

/** The strip shown above a live share link's page: read-only, and as of when. */
export function LiveBanner() {
  const { t } = useT();
  const live = useLive();
  const home = new URL(window.location.href);
  home.search = "";
  home.hash = "";
  const tone =
    live.status === "gone" || live.status === "error"
      ? "bg-red-50 text-red-800"
      : "bg-indigo-50 text-indigo-900";
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-6 py-2 text-sm ${tone}`}
    >
      <span className="font-medium">{t("live.title")}</span>
      <span>
        {live.status === "loading"
          ? t("live.loading")
          : live.status === "gone"
            ? t("live.gone")
            : live.status === "error"
              ? t("live.error")
              : t("live.asOf", { when: new Date(live.updatedAt ?? "").toLocaleString() })}
      </span>
      {live.status === "ok" ? (
        <span className="text-xs opacity-80">{t("live.notSaved")}</span>
      ) : null}
      <a href={home.toString()} className="ml-auto underline">
        {t("live.openTool")}
      </a>
    </div>
  );
}
