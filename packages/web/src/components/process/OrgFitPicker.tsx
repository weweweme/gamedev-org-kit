import { pickText } from "@gamedev-org-kit/core";
import { genreTemplates, sizeTemplates } from "../../data";
import { useDocs } from "../../docStore";
import { useT } from "../../i18n";

export function OrgFitPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string | undefined) => void;
}) {
  const { t, lang } = useT();
  const docs = useDocs((s) => s.docs);
  const userDocs = Object.values(docs).sort((a, b) =>
    pickText(a.name, lang).localeCompare(pickText(b.name, lang)),
  );
  return (
    <label className="flex min-w-0 max-w-full items-center gap-2 text-sm text-slate-600">
      <span className="shrink-0 whitespace-nowrap">{t("process.fit.applyOrg")}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value || undefined)}
        className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800"
      >
        <option value="">{t("process.fit.none")}</option>
        <optgroup label={t("doc.sizeTemplates")}>
          {sizeTemplates.map((o) => (
            <option key={o.id} value={o.id}>
              {pickText(o.name, lang)}
            </option>
          ))}
        </optgroup>
        <optgroup label={t("doc.genreTemplates")}>
          {genreTemplates.map((o) => (
            <option key={o.id} value={o.id}>
              {pickText(o.name, lang)}
            </option>
          ))}
        </optgroup>
        {userDocs.length ? (
          <optgroup label={t("process.fit.myDocs")}>
            {userDocs.map((o) => (
              <option key={o.id} value={o.id}>
                {pickText(o.name, lang)}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>
    </label>
  );
}
