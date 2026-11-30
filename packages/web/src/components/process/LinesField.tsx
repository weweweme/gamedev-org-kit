import { pickText } from "@gamedev-org-kit/core";
import type { LocalizedText } from "@gamedev-org-kit/schema";
import { useEffect, useState } from "react";
import type { Lang } from "../../i18n";
import { Field, inputClass, setText } from "../fields";

/**
 * One item per line in the current language. Line i keeps item i's other languages.
 * Commits on blur so typing Enter does not drop the new empty line.
 */
export function LinesField({
  label,
  items,
  lang,
  onCommit,
}: {
  label: string;
  items: LocalizedText[] | undefined;
  lang: Lang;
  onCommit: (items: LocalizedText[]) => void;
}) {
  const shown = (items ?? []).map((item) => pickText(item, lang)).join("\n");
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  return (
    <Field label={label}>
      <textarea
        value={draft}
        rows={Math.max(2, draft.split("\n").length)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft === shown) return;
          const lines = draft.split("\n").map((line) => line.trim());
          // A cleared line removes the whole item, other languages included; otherwise the
          // English text would linger and show up again as the line's fallback.
          onCommit(lines.flatMap((line, i) => (line ? [setText(items?.[i], lang, line)] : [])));
        }}
        className={inputClass}
        aria-label={label}
      />
    </Field>
  );
}
