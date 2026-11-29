import { pickText } from "@gamedev-org-kit/core";
import { useCurrentOrg } from "../currentOrg";
import { disciplines } from "../disciplines";
import { useView } from "../store";
import { useOrgViews } from "../useOrgView";
import { DocBar } from "./DocBar";
import { NoticeBanner } from "./NoticeBanner";

export function OrgToolbar() {
  const { detail, variantId, query, setDetail, setVariant, setQuery, setCollapsed } = useView();
  const { org } = useCurrentOrg();
  const { full, matchIds, detailedOnlyMatchCount } = useOrgViews();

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
          <legend className="sr-only">보기 수준</legend>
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
              {level === "simple" ? "간편" : "세부"}
            </button>
          ))}
        </fieldset>

        {org?.variants?.length ? (
          <label className="flex items-center gap-2 text-slate-600">
            구조
            <select
              value={variantId ?? ""}
              onChange={(e) => setVariant(e.target.value || undefined)}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-slate-800"
            >
              <option value="">기본</option>
              {org.variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {pickText(v.name, "ko")}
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
            모두 펼치기
          </button>
          <button
            type="button"
            onClick={collapseToTeams}
            className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100"
          >
            팀 단위로 접기
          </button>
        </div>

        <div className="relative ml-auto flex items-center">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="역할 검색 (예: 모델러, TA, Animator)"
            aria-label="역할 검색"
            className="w-64 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
          />
        </div>
      </div>

      {searching || variantId ? (
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
          {variantId ? (
            <span>
              {pickText(org?.variants?.find((v) => v.id === variantId)?.description, "ko")}
            </span>
          ) : null}
          {searching ? (
            <span>
              {matchIds.length > 0 ? `${matchIds.length}개 일치` : "일치하는 역할 없음"}
              {detailedOnlyMatchCount > 0 ? (
                <>
                  {" · "}
                  <button
                    type="button"
                    onClick={() => setDetail("detailed")}
                    className="font-medium text-slate-700 underline"
                  >
                    세부 보기에서 {detailedOnlyMatchCount}개 더 보기
                  </button>
                </>
              ) : null}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="hidden flex-wrap gap-x-3 gap-y-1 lg:flex">
        {Object.entries(disciplines).map(([id, d]) => (
          <span key={id} className="inline-flex items-center gap-1 text-xs text-slate-500">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: d.color }} />
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}
