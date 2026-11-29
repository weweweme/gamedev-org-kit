import { useEffect, useRef, useState } from "react";
import type { ImageFormat } from "../exportImage";
import { useT } from "../i18n";
import { useView } from "../store";

/** "이미지로 저장" button with PNG / SVG choices. */
export function ExportMenu({ onExport }: { onExport: (format: ImageFormat) => Promise<void> }) {
  const { t } = useT();
  const setNotice = useView((s) => s.setNotice);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (menu.current && !menu.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const run = async (format: ImageFormat) => {
    setOpen(false);
    setBusy(true);
    try {
      await onExport(format);
    } catch (e) {
      setNotice({
        kind: "error",
        title: t("export.failed"),
        details: [e instanceof Error ? e.message : String(e)],
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative" ref={menu}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        disabled={busy}
        aria-expanded={open}
        className="rounded-md border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-50"
      >
        {busy ? t("export.busy") : t("export.button")}
      </button>
      {open ? (
        <div className="absolute right-0 z-20 mt-1 w-56 rounded-lg border border-slate-200 bg-white p-1 text-sm shadow-lg">
          {(["png", "svg"] as const).map((format) => (
            <button
              key={format}
              type="button"
              onClick={() => void run(format)}
              className="block w-full rounded-md px-3 py-2 text-left hover:bg-slate-100"
            >
              <span className="font-medium text-slate-800">{format.toUpperCase()}</span>
              <span className="block text-xs text-slate-500">{t(`export.${format}Hint`)}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
