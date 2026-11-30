import type { Person } from "@gamedev-org-kit/schema";
import { useState } from "react";
import { useT } from "../../i18n";
import { inputClass } from "../fields";

/** People in one position: edit names and titles, add by typing a name and pressing Enter. */
export function PeopleField({
  people,
  headcount,
  onChange,
}: {
  people: Person[];
  headcount: number | undefined;
  onChange: (people: Person[]) => void;
}) {
  const { t } = useT();
  const [draft, setDraft] = useState("");
  const add = () => {
    const name = draft.trim();
    if (!name) return;
    onChange([...people, { name }]);
    setDraft("");
  };
  const set = (index: number, patch: Partial<Person>) =>
    onChange(people.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  const open = headcount !== undefined ? headcount - people.length : 0;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-semibold text-slate-500">{t("people.title")}</span>
        {headcount !== undefined && people.length > 0 ? (
          <span className={`text-xs ${open > 0 ? "text-amber-700" : "text-slate-500"}`}>
            {t("people.assigned", { assigned: people.length, count: headcount })}
            {open > 0 ? ` · ${t("people.open", { count: open })}` : ""}
          </span>
        ) : null}
      </div>
      {people.map((person, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows have no stable id; order is the identity
        <div key={index} className="flex items-center gap-1.5">
          <input
            type="text"
            value={person.name}
            onChange={(e) => set(index, { name: e.target.value })}
            onBlur={() => {
              // Tidy on leaving the field: trim, and drop a row whose name was cleared.
              const name = person.name.trim();
              if (!name) onChange(people.filter((_, i) => i !== index));
              else if (name !== person.name) set(index, { name });
            }}
            className={`${inputClass} flex-[3]`}
            aria-label={t("people.name")}
          />
          <input
            type="text"
            value={person.title ?? ""}
            placeholder={t("people.titlePlaceholder")}
            onChange={(e) => set(index, { title: e.target.value })}
            onBlur={() => {
              const title = person.title?.trim();
              if (title !== person.title) set(index, { title: title ?? "" });
            }}
            className={`${inputClass} flex-[2]`}
            aria-label={t("people.titleLabel")}
          />
          <button
            type="button"
            onClick={() => onChange(people.filter((_, i) => i !== index))}
            className="rounded px-1.5 py-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
            aria-label={t("people.remove", { name: person.name })}
          >
            ✕
          </button>
        </div>
      ))}
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={draft}
          placeholder={t("people.addPlaceholder")}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add();
            }
          }}
          className={inputClass}
          aria-label={t("people.addLabel")}
        />
        <button
          type="button"
          onClick={add}
          disabled={!draft.trim()}
          className="shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40"
        >
          {t("people.add")}
        </button>
      </div>
      <p className="text-xs leading-relaxed text-slate-400">{t("people.privacy")}</p>
    </div>
  );
}
