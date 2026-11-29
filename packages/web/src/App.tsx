import { pickText } from "@gamedev-org-kit/core";
import { ReactFlowProvider } from "@xyflow/react";
import { OrgChart } from "./components/OrgChart";
import { ProcessView } from "./components/ProcessView";
import { RolePanel } from "./components/RolePanel";
import { orgs } from "./data";
import { disciplines } from "./disciplines";
import { type Tab, useView } from "./store";

const tabs: { id: Tab; label: string }[] = [
  { id: "org", label: "조직도" },
  { id: "process", label: "개발 프로세스" },
];

function OrgToolbar() {
  const { orgId, detail, variantId, setDetail, setVariant } = useView();
  const org = orgs.find((o) => o.id === orgId);
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-6 py-3 text-sm">
      <fieldset className="inline-flex rounded-lg bg-slate-100 p-0.5">
        <legend className="sr-only">보기 수준</legend>
        {(["simple", "detailed"] as const).map((level) => (
          <button
            key={level}
            type="button"
            onClick={() => setDetail(level)}
            className={[
              "rounded-md px-3 py-1",
              detail === level ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600",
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

      {variantId ? (
        <span className="text-xs text-slate-500">
          {pickText(org?.variants?.find((v) => v.id === variantId)?.description, "ko")}
        </span>
      ) : null}

      <div className="ml-auto hidden flex-wrap gap-x-3 gap-y-1 lg:flex">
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

export function App() {
  const { tab, setTab, selectedRoleId } = useView();
  const org = orgs[0];

  return (
    <div className="flex h-screen flex-col bg-white text-slate-900">
      <header className="flex items-center gap-6 border-b border-slate-200 px-6 py-3">
        <h1 className="text-base font-semibold">gamedev-org-kit</h1>
        <nav className="flex gap-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={[
                "rounded-md px-3 py-1.5 text-sm",
                tab === t.id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100",
              ].join(" ")}
            >
              {t.label}
            </button>
          ))}
        </nav>
        {tab === "org" && org ? (
          <span className="hidden text-sm text-slate-500 md:inline">
            {pickText(org.name, "ko")}
          </span>
        ) : null}
        <a
          href="https://github.com/weweweme/gamedev-org-kit"
          className="ml-auto text-sm text-slate-500 hover:text-slate-900"
          target="_blank"
          rel="noreferrer"
        >
          GitHub
        </a>
      </header>

      {tab === "org" ? <OrgToolbar /> : null}

      <main className="relative flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          {tab === "org" ? (
            <ReactFlowProvider>
              <OrgChart />
            </ReactFlowProvider>
          ) : (
            <ProcessView />
          )}
        </div>
        {selectedRoleId ? (
          <div className="absolute inset-0 z-10 md:static md:inset-auto">
            <RolePanel />
          </div>
        ) : null}
      </main>
    </div>
  );
}
