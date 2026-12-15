import { pickText, type SyncKind } from "@gamedev-org-kit/core";
import { useEffect, useState } from "react";
import { readOwnWorkspace, type WorkspaceDocs } from "../drafts";
import { useT } from "../i18n";
import { type Doc, putAsEdit } from "../sync/engine";
import { Dialog } from "./Dialog";

const GROUPS: { kind: SyncKind; key: keyof WorkspaceDocs }[] = [
  { kind: "org", key: "orgs" },
  { kind: "process", key: "processes" },
  { kind: "plan", key: "plans" },
];

/** Copies documents from the user's own workspace into the open team's. */
export function ImportOwnDialog({ team, onClose }: { team: string; onClose: () => void }) {
  const { t, lang } = useT();
  const [docs, setDocs] = useState<WorkspaceDocs | undefined>();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [done, setDone] = useState<number | undefined>();

  useEffect(() => {
    void readOwnWorkspace().then(setDocs);
  }, []);

  const all = docs
    ? GROUPS.flatMap(({ kind, key }) =>
        (docs[key] as Doc[]).map((doc) => ({ kind, doc, pick: `${kind}/${doc.id}` })),
      )
    : [];

  const copy = () => {
    let count = 0;
    for (const item of all) {
      if (!picked.has(item.pick)) continue;
      putAsEdit(item.kind, item.doc);
      count++;
    }
    setPicked(new Set());
    setDone(count);
  };

  return (
    <Dialog title={t("importOwn.title", { team })} onClose={onClose}>
      <p className="text-xs text-slate-500">{t("importOwn.explain")}</p>
      {done !== undefined ? (
        <p role="status" className="rounded-md bg-emerald-50 px-2.5 py-2 text-xs text-emerald-900">
          {t("importOwn.done", { count: done })}
        </p>
      ) : null}
      {docs === undefined ? <p className="text-slate-500">{t("teams.loading")}</p> : null}
      {docs && all.length === 0 ? <p className="text-slate-500">{t("importOwn.empty")}</p> : null}
      {all.length ? (
        <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
          {all.map((item) => (
            <li key={item.pick} className="px-2.5 py-1.5">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={picked.has(item.pick)}
                  onChange={(event) => {
                    const next = new Set(picked);
                    if (event.target.checked) next.add(item.pick);
                    else next.delete(item.pick);
                    setPicked(next);
                  }}
                />
                <span className="rounded bg-slate-100 px-1 text-xs text-slate-600">
                  {t(`app.tabs.${item.kind}`)}
                </span>
                <span className="truncate">{pickText(item.doc.name, lang) || item.doc.id}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={picked.size === 0}
          onClick={copy}
          className="rounded-md bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-700 disabled:opacity-40"
        >
          {t("importOwn.submit", { count: picked.size })}
        </button>
      </div>
    </Dialog>
  );
}
