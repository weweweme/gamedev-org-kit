import { useCallback, useEffect, useState } from "react";
import { type CheckResult, checksText, runChecks } from "../cloud/diagnostics";
import { useT } from "../i18n";
import { Dialog } from "./Dialog";

const MARK = {
  ok: { icon: "✓", tone: "bg-emerald-100 text-emerald-800" },
  warn: { icon: "!", tone: "bg-amber-100 text-amber-800" },
  fail: { icon: "✗", tone: "bg-red-100 text-red-800" },
  skip: { icon: "–", tone: "bg-slate-100 text-slate-500" },
} as const;

/** Goes through what the account server needs and says, step by step, what works and what to fix. */
export function ServerCheckDialog({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const [results, setResults] = useState<CheckResult[]>([]);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);

  const run = useCallback(async () => {
    setRunning(true);
    setCopied(false);
    setResults([]);
    try {
      setResults(await runChecks(setResults));
    } finally {
      setRunning(false);
    }
  }, []);
  useEffect(() => {
    void run();
  }, [run]);

  const values = (r: CheckResult) => {
    const v = { ...r.values };
    if (typeof v.role === "string") v.role = t(`teams.roles.${v.role}`);
    if (typeof v.at === "string" && v.at) v.at = new Date(v.at).toLocaleString();
    return v;
  };
  const message = (r: CheckResult) =>
    r.state === "skip"
      ? t(`diagnostics.skip.${r.reason}`)
      : t(`diagnostics.${r.id}.${r.reason}`, values(r));
  const fix = (r: CheckResult) =>
    r.state === "fail" || r.state === "warn"
      ? t(`diagnostics.${r.id}.fix`, { defaultValue: "", ...values(r) })
      : "";
  const failed = results.filter((r) => r.state === "fail").length;

  return (
    <Dialog title={t("diagnostics.title")} onClose={onClose}>
      <p className="text-xs text-slate-500">{t("diagnostics.explain")}</p>
      <ol aria-label={t("diagnostics.list")} className="space-y-1.5">
        {results.map((r) => (
          <li key={r.id} className="flex items-start gap-2 text-sm">
            <span
              role="img"
              aria-label={t(`diagnostics.state.${r.state}`)}
              className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${MARK[r.state].tone}`}
            >
              {MARK[r.state].icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="font-medium text-slate-800">{t(`diagnostics.${r.id}.title`)}</span>
              <span className="text-slate-600"> — {message(r)}</span>
              {fix(r) ? <span className="block text-xs text-slate-500">{fix(r)}</span> : null}
            </span>
          </li>
        ))}
      </ol>
      <p role="status" className="text-sm text-slate-700">
        {running
          ? t("diagnostics.running")
          : failed
            ? t("diagnostics.failed", { count: failed })
            : t("diagnostics.allGood")}
      </p>
      <div className="flex flex-wrap gap-2 text-sm">
        <button
          type="button"
          disabled={running}
          onClick={() => void run()}
          className="rounded-md bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-700 disabled:opacity-40"
        >
          {t("diagnostics.again")}
        </button>
        <button
          type="button"
          disabled={running || !results.length}
          onClick={() => {
            const text = checksText(results, message, (id) => t(`diagnostics.${id}.title`));
            void navigator.clipboard?.writeText(text).then(() => setCopied(true));
          }}
          className="rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-50 disabled:opacity-40"
        >
          {copied ? t("diagnostics.copied") : t("diagnostics.copy")}
        </button>
      </div>
    </Dialog>
  );
}

/** The small "Check the server" link under the account section. */
export function ServerCheckLink() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs text-slate-500 underline hover:text-slate-800"
      >
        {t("diagnostics.open")}
      </button>
      {open ? <ServerCheckDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}
