import { useEffect } from "react";
import { useT } from "../i18n";
import { useView } from "../store";

const styles = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  error: "border-red-200 bg-red-50 text-red-900",
} as const;

/** File results and validation problems. Success messages close by themselves. */
export function NoticeBanner() {
  const { t } = useT();
  const { notice, setNotice } = useView();

  useEffect(() => {
    if (notice?.kind !== "success") return;
    const timer = setTimeout(() => setNotice(undefined), 3000);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);

  if (!notice) return null;

  return (
    <div
      role={notice.kind === "error" ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-md border px-3 py-2 text-sm ${styles[notice.kind]}`}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium">{notice.title}</p>
        {notice.details?.length ? (
          <ul className="max-h-32 list-disc space-y-0.5 overflow-y-auto pl-5 font-mono text-xs">
            {notice.details.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => setNotice(undefined)}
        className="rounded p-0.5 opacity-60 hover:opacity-100"
        aria-label={t("notice.close")}
      >
        ✕
      </button>
    </div>
  );
}
