import { pickText } from "@gamedev-org-kit/core";
import { ReactFlowProvider } from "@xyflow/react";
import { useEffect } from "react";
import { EditorPanel } from "./components/editor/EditorPanel";
import { LiveBanner } from "./components/LiveBanner";
import { OrgChart } from "./components/OrgChart";
import { OrgToolbar } from "./components/OrgToolbar";
import { PlanView } from "./components/plan/PlanView";
import { ProcessView } from "./components/process/ProcessView";
import { RoleLibrary } from "./components/RoleLibrary";
import { RolePanel } from "./components/RolePanel";
import { SyncButton } from "./components/SyncButton";
import { UpdatePrompt } from "./components/UpdatePrompt";
import { useCurrentOrg, useEditing } from "./currentOrg";
import { redo, undo } from "./docStore";
import { saveOrg } from "./files";
import { languages, setLang, useT } from "./i18n";
import { liveToken } from "./live";
import { redoPlan, undoPlan } from "./planStore";
import { redoProcess, undoProcess, useCurrentProcess, useEditingProcess } from "./processDocStore";
import { saveProcess } from "./processFiles";
import { type Tab, useView } from "./store";

const tabs: Tab[] = ["org", "library", "process", "plan"];

export function App() {
  const { t, lang } = useT();
  const { tab, setTab, selectedRoleId } = useView();
  const { org, editable } = useCurrentOrg();
  const editingOrg = useEditing() && tab === "org";
  const { process, editable: processEditable } = useCurrentProcess();
  const editingProcess = useEditingProcess() && tab === "process";
  const editing = editingOrg || editingProcess;

  // Ctrl+S saves the current chart or process to a file (own documents only).
  useEffect(() => {
    const target =
      tab === "org" && editable && org
        ? (saveAs: boolean) => saveOrg(org, { saveAs })
        : tab === "process" && processEditable && process
          ? (saveAs: boolean) => saveProcess(process, { saveAs })
          : undefined;
    if (!target) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void target(event.shiftKey);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editable, org, tab, processEditable, process]);

  // Undo/redo shortcuts while editing (and always in the Plan tab); text fields keep their own.
  const planTab = tab === "plan";
  useEffect(() => {
    if (!editing && !planTab) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        if (planTab) undoPlan();
        else if (editingProcess) undoProcess();
        else undo();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        if (planTab) redoPlan();
        else if (editingProcess) redoProcess();
        else redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, editingProcess, planTab]);

  return (
    <div className="flex h-screen flex-col bg-white text-slate-900">
      <header className="flex items-center gap-6 border-b border-slate-200 px-6 py-3">
        <h1 className="text-base font-semibold">gamedev-org-kit</h1>
        <nav className="flex gap-1">
          {tabs.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={[
                "rounded-md px-3 py-1.5 text-sm",
                tab === id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100",
              ].join(" ")}
            >
              {t(`app.tabs.${id}`)}
            </button>
          ))}
        </nav>
        {tab === "org" && org ? (
          <span className="hidden text-sm text-slate-500 md:inline">
            {pickText(org.name, lang)}
          </span>
        ) : null}
        <fieldset className="ml-auto inline-flex rounded-lg bg-slate-100 p-0.5 text-sm">
          <legend className="sr-only">{t("app.language")}</legend>
          {languages.map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLang(code)}
              aria-pressed={lang === code}
              className={[
                "rounded-md px-2.5 py-0.5",
                lang === code ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-500",
              ].join(" ")}
            >
              {code === "ko" ? "한국어" : "English"}
            </button>
          ))}
        </fieldset>
        {liveToken ? null : <SyncButton />}
        <a
          href="https://github.com/weweweme/gamedev-org-kit"
          className="text-sm text-slate-500 hover:text-slate-900"
          target="_blank"
          rel="noreferrer"
        >
          GitHub
        </a>
      </header>
      {liveToken ? <LiveBanner /> : null}

      {tab === "org" ? <OrgToolbar /> : null}

      <main className="relative flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          {tab === "org" ? (
            <ReactFlowProvider>
              <OrgChart />
            </ReactFlowProvider>
          ) : tab === "library" ? (
            <RoleLibrary />
          ) : tab === "process" ? (
            <ProcessView />
          ) : (
            <PlanView />
          )}
        </div>
        {editingOrg && org ? (
          <div className="absolute inset-0 z-10 md:static md:inset-auto">
            <EditorPanel org={org} />
          </div>
        ) : selectedRoleId ? (
          <div className="absolute inset-0 z-10 md:static md:inset-auto">
            <RolePanel />
          </div>
        ) : null}
      </main>
      <UpdatePrompt />
    </div>
  );
}
