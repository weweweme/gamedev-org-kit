import type { LocalizedText } from "@gamedev-org-kit/schema";
import type { ReactNode } from "react";
import type { Lang } from "../i18n";

/** Shared form pieces for the chart editor and the process editor. */

export const inputClass =
  "w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-slate-400 focus:outline-none";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="block space-y-1">
      <span className="text-xs font-semibold text-slate-500">{label}</span>
      {children}
    </div>
  );
}

/** Sets one language of a localized text, keeping the others (may leave it empty). */
export const setText = (
  text: LocalizedText | undefined,
  lang: Lang,
  value: string,
): LocalizedText => {
  const next: LocalizedText = { ...text };
  if (value) next[lang] = value;
  else delete next[lang];
  return next;
};

/** Like setText, but null when no language is left (to remove an optional field). */
export const withText = (
  text: LocalizedText | undefined,
  lang: Lang,
  value: string,
): LocalizedText | null => {
  const next = setText(text, lang, value);
  return Object.keys(next).length > 0 ? next : null;
};

/** For required text: never leaves the field without any language. */
export const required = (text: LocalizedText, lang: Lang, value: string): LocalizedText => {
  const next = setText(text, lang, value);
  return Object.keys(next).length ? next : { [lang]: value };
};
