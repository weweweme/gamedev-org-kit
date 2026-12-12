import { useRegisterSW } from "virtual:pwa-register/react";
import { useT } from "../i18n";

/** Tells the user when the app works offline, and asks before switching to a new version. */
export function UpdatePrompt() {
  const { t } = useT();
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!offlineReady && !needRefresh) return null;
  const close = () => {
    setOfflineReady(false);
    setNeedRefresh(false);
  };

  return (
    <div
      role="status"
      className="fixed right-4 bottom-4 z-50 flex max-w-sm items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 shadow-lg"
    >
      <span>{needRefresh ? t("pwa.needRefresh") : t("pwa.offlineReady")}</span>
      {needRefresh ? (
        <button
          type="button"
          onClick={() => void updateServiceWorker(true)}
          className="shrink-0 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700"
        >
          {t("pwa.reload")}
        </button>
      ) : null}
      <button
        type="button"
        onClick={close}
        className="shrink-0 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
      >
        {needRefresh ? t("pwa.later") : t("pwa.close")}
      </button>
    </div>
  );
}
