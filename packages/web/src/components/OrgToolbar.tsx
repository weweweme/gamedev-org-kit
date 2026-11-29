import { pickText } from "@gamedev-org-kit/core";
import type { Discipline } from "@gamedev-org-kit/schema";
import { useCurrentOrg } from "../currentOrg";
import { disciplineLabel, disciplines } from "../disciplines";
import { useT } from "../i18n";
import { useView } from "../store";
import { useOrgViews } from "../useOrgView";
import { DocBar } from "./DocBar";
import { NoticeBanner } from "./NoticeBanner";
import { SourceList } from "./SourceList";

export function OrgToolbar() {
  const { t, lang } = useT();
  const {
    detail,
    variantId,
    query,
    showFlows,
    setDetail,
    setVariant,
    setQuery,
    setCollapsed,
    setShowFlows,
  } = useView();
  const { org } = useCurrentOrg();
  const { full, view, matchIds, detailedOnlyMatchCount } = useOrgViews();

  // "팀 단위": fold every node whose children are all individual roles (leaves),
  // so the team structure stays visible at every depth but members are hidden.
  const collapseToTeams = () => {
    const childrenOf = new Map<string, string[]>();
    for (const edge of full.edges) {
      childrenOf.set(edge.source, [...(childrenOf.get(edge.source) ?? []), edge.target]);
    }
    const hasChildren = (id: string) => (childrenOf.get(id)?.length ?? 0) > 0;
    setCollapsed(
      [...childrenOf.keys()].filter((id) =>
        (childrenOf.get(id) ?? []).every((c) => !hasChildren(c)),
      ),
    );
  };

  const searching = query.trim().length > 0;

  return (
    <div className="flex flex-col gap-2 border-b border-slate-200 bg-white px-6 py-3 text-sm">
      <DocBar />
      <NoticeBanner />
      <div className="flex flex-wrap items-center gap-3">
        <fieldset className="inline-flex rounded-lg bg-slate-100 p-0.5">
          <legend className="sr-only">{t("toolbar.detailLevel")}</legend>
          {(["simple", "detailed"] as const).map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setDetail(level)}
              className={[
                "rounded-md px-3 py-1",
                detail === level
                  ? "bg-white font-medium text-slate-900 shadow-sm"
                  : "text-slate-600",
              ].join(" ")}
            >
              {level === "simple" ? t("toolbar.simple") : t("toolbar.detailed")}
            </button>
          ))}
        </fieldset>

        {org?.variants?.length ? (
          <label className="flex items-center gap-2 text-slate-600">
            {t("toolbar.structure")}
            <select
              value={variantId ?? ""}
              onChange={(e) => setVariant(e.target.value || undefined)}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-slate-800"
            >
              <option value="">{t("toolbar.baseStructure")}</option>
              {org.variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {pickText(v.name, lang)}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCollapsed([])}
            className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100"
          >
            {t("toolbar.expandAll")}
          </button>
          <button
            type="button"
            onClick={collapseToTeams}
            className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100"
          >
            {t("toolbar.collapseToTeams")}
          </button>
        </div>

        <button
          type="button"
          aria-pressed={showFlows}
          onClick={() => setShowFlows(!showFlows)}
          className={[
            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1",
            showFlows
              ? "border-indigo-300 bg-indigo-50 font-medium text-indigo-800"
              : "border-slate-200 text-slate-600 hover:bg-slate-100",
          ].join(" ")}
        >
          <span aria-hidden>⇢</span>
          {t("toolbar.flows")}
          {showFlows ? (
            <span className="tabular-nums text-indigo-600">{view.flows.length}</span>
          ) : null}
        </button>

        <div className="relative ml-auto flex items-center">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("toolbar.searchPlaceholder")}
            aria-label={t("toolbar.searchLabel")}
            className="w-64 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
          />
        </div>
      </div>

      {searching || variantId ? (
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
          {variantId ? (
            <span>
              {pickText(org?.variants?.find((v) => v.id === variantId)?.description, lang)}
            </span>
          ) : null}
          {searching ? (
            <span>
              {matchIds.length > 0
                ? t("toolbar.matches", { count: matchIds.length })
                : t("toolbar.noMatches")}
              {detailedOnlyMatchCount > 0 ? (
                <>
                  {" · "}
                  <button
                    type="button"
                    onClick={() => setDetail("detailed")}
                    className="font-medium text-slate-700 underline"
                  >
                    {t("toolbar.moreInDetailed", { count: detailedOnlyMatchCount })}
                  </button>
                </>
              ) : null}
            </span>
          ) : null}
        </div>
      ) : null}

      {org?.description || org?.sources?.length ? (
        <details className="group text-xs text-slate-500">
          <summary className="cursor-pointer select-none hover:text-slate-800">
            {t("toolbar.aboutChart")}
          </summary>
          <div className="mt-1 max-w-3xl space-y-2">
            {org.description ? (
              <p className="leading-relaxed text-slate-600">{pickText(org.description, lang)}</p>
            ) : null}
            {org.sources?.length ? <SourceList sources={org.sources} /> : null}
          </div>
        </details>
      ) : null}

      <div className="hidden flex-wrap gap-x-3 gap-y-1 lg:flex">
        {Object.entries(disciplines).map(([id, d]) => (
          <span key={id} className="inline-flex items-center gap-1 text-xs text-slate-500">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: d.color }} />
            {disciplineLabel(id as Discipline)}
          </span>
        ))}
      </div>
    </div>
  );
}
