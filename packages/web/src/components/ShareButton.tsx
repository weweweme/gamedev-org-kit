import { hasPeople } from "@gamedev-org-kit/core";
import type { Org } from "@gamedev-org-kit/schema";
import { useEffect, useRef, useState } from "react";
import { createShareUrl } from "../files";
import { useT } from "../i18n";

/** Above this, some chat apps and older browsers may cut the link. */
const LONG_URL = 8000;

/** "공유 링크" button with a small panel: include people or not, then copy the link. */
export function ShareButton({ org }: { org: Org }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [includePeople, setIncludePeople] = useState(false);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const withPeople = hasPeople(org);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setCopied(false);
    createShareUrl(org, { includePeople: includePeople && withPeople }).then((next) => {
      if (!cancelled) setUrl(next);
    });
    return () => {
      cancelled = true;
    };
  }, [open, org, includePeople, withPeople]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (panel.current && !panel.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Clipboard can be blocked; the link stays selectable in the field.
      setCopied(false);
    }
  };

  return (
    <div className="relative" ref={panel}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-100"
      >
        {t("share.button")}
      </button>
      {open ? (
        <div className="absolute right-0 z-20 mt-1 w-96 space-y-3 rounded-lg border border-slate-200 bg-white p-4 text-sm shadow-lg">
          <p className="leading-relaxed text-slate-600">{t("share.explain")}</p>
          {withPeople ? (
            <label className="flex items-start gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={includePeople}
                onChange={(e) => setIncludePeople(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                {t("share.includePeople")}
                <span className="block text-xs text-slate-500">{t("share.includePeopleHint")}</span>
              </span>
            </label>
          ) : null}
          <input
            type="text"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
            aria-label={t("share.urlLabel")}
            className="w-full truncate rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-600"
          />
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs ${url.length > LONG_URL ? "text-amber-700" : "text-slate-400"}`}
            >
              {t("share.length", { count: url.length })}
              {url.length > LONG_URL ? ` · ${t("share.tooLong")}` : ""}
            </span>
            <button
              type="button"
              onClick={() => void copy()}
              disabled={!url}
              className="rounded-md bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-700 disabled:opacity-40"
            >
              {copied ? t("share.copied") : t("share.copy")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
