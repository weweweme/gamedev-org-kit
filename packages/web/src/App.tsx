import { pickText } from "@gamedev-org-kit/core";
import { ReactFlowProvider } from "@xyflow/react";
import { OrgChart } from "./components/OrgChart";
import { OrgToolbar } from "./components/OrgToolbar";
import { ProcessView } from "./components/ProcessView";
import { RoleLibrary } from "./components/RoleLibrary";
import { RolePanel } from "./components/RolePanel";
import { orgs } from "./data";
import { type Tab, useView } from "./store";

const tabs: { id: Tab; label: string }[] = [
  { id: "org", label: "조직도" },
  { id: "library", label: "역할 라이브러리" },
  { id: "process", label: "개발 프로세스" },
];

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
          ) : tab === "library" ? (
            <RoleLibrary />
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
