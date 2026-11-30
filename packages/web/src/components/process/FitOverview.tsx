import { type ProcessFit, pickText } from "@gamedev-org-kit/core";
import type { Org } from "@gamedev-org-kit/schema";
import { useT } from "../../i18n";
import { useView } from "../../store";
import { coverageStyle, roleName } from "./fit";

export function FitOverview({ org, fit }: { org: Org; fit: ProcessFit }) {
  const { t, lang } = useT();
  const selectRole = useView((s) => s.selectRole);
  const group = (status: "missing" | "shared", ids: string[]) =>
    ids.length ? (
      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={["w-36 shrink-0 text-xs font-semibold", coverageStyle[status].text].join(" ")}
        >
          {t(status === "missing" ? "process.fit.missingRoles" : "process.fit.sharedRoles")}{" "}
          {ids.length}
        </span>
        {ids.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => selectRole(id)}
            className={[
              "rounded-full border px-2 py-0.5 text-xs text-slate-700 hover:border-slate-500",
              coverageStyle[status].chip,
            ].join(" ")}
          >
            {roleName(id, lang)}
          </button>
        ))}
      </div>
    ) : null;
  return (
    <section className="max-w-5xl space-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
      <h3 className="text-sm font-semibold text-slate-800">
        {t("process.fit.summaryTitle", { org: pickText(org.name, lang) })}
      </h3>
      {fit.missingRoles.length || fit.sharedRoles.length ? (
        <>
          {group("missing", fit.missingRoles)}
          {group("shared", fit.sharedRoles)}
        </>
      ) : (
        <p className="text-sm text-emerald-700">{t("process.fit.allCovered")}</p>
      )}
    </section>
  );
}
