import { pickText } from "@gamedev-org-kit/core";
import { useEffect, useMemo, useState } from "react";
import {
  type HistoryEntry,
  loadHistory,
  loadMembers,
  restoreVersion,
  type Team,
  useCloud,
} from "../cloud/cloudStore";
import { useT } from "../i18n";
import { Dialog } from "./Dialog";

/** The team's recent changes: who changed which document when, and bringing a version back. */
export function HistoryDialog({ team, onClose }: { team: Team; onClose: () => void }) {
  const { t, lang } = useT();
  const me = useCloud((state) => state.user?.id);
  const [entries, setEntries] = useState<HistoryEntry[] | undefined>();
  const [names, setNames] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [restored, setRestored] = useState<string | undefined>();
  const canRestore = team.role !== "viewer";

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [history, members] = await Promise.all([loadHistory(team.id), loadMembers(team.id)]);
        if (!live) return;
        setEntries(history);
        setNames(Object.fromEntries(members.map((m) => [m.userId, m.name ?? ""])));
      } catch {
        if (live) setFailed(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [team.id]);

  // The newest entry of each document is what it holds now: nothing to bring back.
  const current = useMemo(() => {
    const seen = new Set<string>();
    const ids = new Set<number>();
    for (const entry of entries ?? []) {
      const key = `${entry.kind}/${entry.slug}`;
      if (!seen.has(key)) {
        seen.add(key);
        ids.add(entry.id);
      }
    }
    return ids;
  }, [entries]);

  const who = (id: string | null) =>
    id === me ? t("history.me") : (id && names[id]) || t("teams.noName");

  return (
    <Dialog
      title={t("history.title", { name: team.personal ? t("teams.own") : team.name })}
      onClose={onClose}
    >
      <p className="text-xs text-slate-500">{t("history.explain")}</p>
      {restored ? (
        <p role="status" className="rounded-md bg-emerald-50 px-2.5 py-2 text-xs text-emerald-900">
          {t("history.restored", { name: restored })}
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="rounded-md bg-red-50 px-2.5 py-2 text-xs text-red-800">
          {t("cloud.errors.other")}
        </p>
      ) : null}
      {entries === undefined && !failed ? (
        <p className="text-slate-500">{t("teams.loading")}</p>
      ) : null}
      {entries?.length === 0 ? <p className="text-slate-500">{t("history.empty")}</p> : null}
      {entries?.length ? (
        <ul className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
          {entries.map((entry) => {
            const name = pickText(entry.name ?? undefined, lang) || entry.slug;
            return (
              <li key={entry.id} className="flex items-center gap-2 px-2.5 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate">
                    <span className="mr-1.5 rounded bg-slate-100 px-1 text-xs text-slate-600">
                      {t(`app.tabs.${entry.kind}`)}
                    </span>
                    {name}
                    {entry.deleted ? (
                      <span className="ml-1.5 text-xs text-red-700">{t("history.deleted")}</span>
                    ) : null}
                  </p>
                  <p className="text-xs text-slate-500">
                    {new Date(entry.changedAt).toLocaleString()} · {who(entry.changedBy)} · v
                    {entry.version}
                  </p>
                </div>
                {current.has(entry.id) ? (
                  <span className="text-xs text-slate-400">{t("history.current")}</span>
                ) : canRestore && !entry.deleted ? (
                  <button
                    type="button"
                    onClick={() =>
                      void restoreVersion(entry).then(
                        () => setRestored(name),
                        () => setFailed(true),
                      )
                    }
                    aria-label={t("history.restoreOne", { name, version: entry.version })}
                    className="rounded-md border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-100"
                  >
                    {t("history.restore")}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Dialog>
  );
}
