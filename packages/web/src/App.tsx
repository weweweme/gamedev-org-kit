import { pickText } from "@gamedev-org-kit/core";
import { ReactFlowProvider } from "@xyflow/react";
import { lazy, Suspense, useEffect } from "react";
import { ContributeDialog } from "./components/ContributeDialog";
import { EditorPanel } from "./components/editor/EditorPanel";
import { LiveBanner } from "./components/LiveBanner";
import { OrgChart } from "./components/OrgChart";
import { OrgToolbar } from "./components/OrgToolbar";
import { RolePanel } from "./components/RolePanel";
import { SyncButton } from "./components/SyncButton";
import { Tour } from "./components/Tour";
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
import { openTour } from "./tour";

const tabs: Tab[] = ["org", "library", "process", "plan"];

// The org chart opens first; the other tabs load when they are opened.
const RoleLibrary = lazy(() =>
  import("./components/RoleLibrary").then((m) => ({ default: m.RoleLibrary })),
);
const ProcessView = lazy(() =>
  import("./components/process/ProcessView").then((m) => ({ default: m.ProcessView })),
);
const PlanView = lazy(() =>
  import("./components/plan/PlanView").then((m) => ({ default: m.PlanView })),
);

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
      {/* On a phone the tabs take their own scrolling row under the title and controls. */}
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-slate-200 px-4 py-2 md:flex-nowrap md:px-6 md:py-3">
        <h1 className="whitespace-nowrap text-base font-semibold">gamedev-org-kit</h1>
        <nav className="order-last -mx-1 flex w-full gap-1 overflow-x-auto px-1 md:order-none md:mx-0 md:w-auto md:px-0">
          {tabs.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={[
                "shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-sm",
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
                "whitespace-nowrap rounded-md px-2.5 py-0.5",
                lang === code ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-600",
              ].join(" ")}
            >
              {/* Short labels on a phone so the controls stay on the title's row. */}
              <span className="sm:hidden">{code.toUpperCase()}</span>
              <span className="hidden sm:inline">{code === "ko" ? "한국어" : "English"}</span>
            </button>
          ))}
        </fieldset>
        {liveToken ? null : (
          <button
            type="button"
            onClick={openTour}
            aria-label={t("tour.open")}
            title={t("tour.open")}
            className="flex size-7 items-center justify-center rounded-full border border-slate-200 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            ?
          </button>
        )}
        {liveToken ? null : <SyncButton />}
        <a
          href="https://github.com/weweweme/gamedev-org-kit"
          className="hidden text-sm text-slate-500 hover:text-slate-900 sm:inline"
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
          ) : (
            <Suspense
              fallback={<p className="p-6 text-sm text-slate-500">{t("common.loading")}</p>}
            >
              {tab === "library" ? (
                <RoleLibrary />
              ) : tab === "process" ? (
                <ProcessView />
              ) : (
                <PlanView />
              )}
            </Suspense>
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
      {liveToken ? null : <Tour />}
      <ContributeDialog />
    </div>
  );
}
