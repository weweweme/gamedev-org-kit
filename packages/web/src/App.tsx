import { pickText } from "@gamedev-org-kit/core";
import { ReactFlowProvider } from "@xyflow/react";
import { useEffect } from "react";
import { EditorPanel } from "./components/EditorPanel";
import { OrgChart } from "./components/OrgChart";
import { OrgToolbar } from "./components/OrgToolbar";
import { ProcessView } from "./components/ProcessView";
import { RoleLibrary } from "./components/RoleLibrary";
import { RolePanel } from "./components/RolePanel";
import { useCurrentOrg, useEditing } from "./currentOrg";
import { redo, undo } from "./docStore";
import { saveOrg } from "./files";
import { languages, setLang, useT } from "./i18n";
import { type Tab, useView } from "./store";

const tabs: Tab[] = ["org", "library", "process"];

export function App() {
  const { t, lang } = useT();
  const { tab, setTab, selectedRoleId } = useView();
  const { org, editable } = useCurrentOrg();
  const editing = useEditing() && tab === "org";

  // Ctrl+S saves the current chart to a file (own charts only).
  useEffect(() => {
    if (!editable || !org || tab !== "org") return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveOrg(org, { saveAs: event.shiftKey });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editable, org, tab]);

  // Undo/redo shortcuts while editing; text fields keep their own native undo.
  useEffect(() => {
    if (!editing) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing]);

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
        <a
          href="https://github.com/weweweme/gamedev-org-kit"
          className="text-sm text-slate-500 hover:text-slate-900"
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
        {editing && org ? (
          <div className="absolute inset-0 z-10 md:static md:inset-auto">
            <EditorPanel org={org} />
          </div>
        ) : selectedRoleId ? (
          <div className="absolute inset-0 z-10 md:static md:inset-auto">
            <RolePanel />
          </div>
        ) : null}
      </main>
    </div>
  );
}
