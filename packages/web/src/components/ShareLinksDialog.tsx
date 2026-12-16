import { pickText, type SyncKey, type SyncKind, splitSyncKey } from "@gamedev-org-kit/core";
import { useCallback, useEffect, useState } from "react";
import {
  createShareLink,
  listShareLinks,
  removeShareLink,
  type ShareLink,
  shareLinkUrl,
  type Team,
} from "../cloud/cloudStore";
import { useT } from "../i18n";
import { localDocs } from "../sync/engine";
import { Dialog } from "./Dialog";

/** Live, read-only links to the team's documents: make one, copy it, or end it. */
export function ShareLinksDialog({ team, onClose }: { team: Team; onClose: () => void }) {
  const { t, lang } = useT();
  const docs = [...localDocs()].map(([key, doc]) => ({ key, ...splitSyncKey(key), doc }));
  const nameOf = (kind: SyncKind, id: string) => {
    const doc = docs.find((d) => d.kind === kind && d.id === id)?.doc;
    return (doc && pickText(doc.name, lang)) || id;
  };
  const [links, setLinks] = useState<ShareLink[] | undefined>();
  const [picked, setPicked] = useState(docs[0]?.key ?? "");
  const [costs, setCosts] = useState(false);
  const [people, setPeople] = useState(false);
  const [made, setMade] = useState<string | undefined>();
  const [copied, setCopied] = useState<string | undefined>();
  const [failed, setFailed] = useState(false);
  const kind = picked ? splitSyncKey(picked as SyncKey).kind : undefined;

  const refresh = useCallback(async () => {
    try {
      setLinks(await listShareLinks(team.id));
    } catch {
      setFailed(true);
    }
  }, [team.id]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const act = async (run: () => Promise<void>) => {
    setFailed(false);
    try {
      await run();
      await refresh();
    } catch {
      setFailed(true);
    }
  };
  const copy = (url: string) => void navigator.clipboard?.writeText(url).then(() => setCopied(url));

  return (
    <Dialog
      title={t("liveShare.title", { name: team.personal ? t("teams.own") : team.name })}
      onClose={onClose}
    >
      <p className="text-xs text-slate-500">{t("liveShare.explain")}</p>

      {docs.length ? (
        <section aria-label={t("liveShare.new")} className="space-y-2 rounded-md bg-slate-50 p-2.5">
          <label className="flex items-center gap-2">
            <span className="shrink-0 text-xs font-medium text-slate-600">
              {t("liveShare.document")}
            </span>
            <select
              value={picked}
              onChange={(event) => setPicked(event.target.value)}
              className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1"
            >
              {docs.map((d) => (
                <option key={d.key} value={d.key}>
                  {t(`app.tabs.${d.kind}`)} · {pickText(d.doc.name, lang) || d.id}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
            {kind === "plan" ? (
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={costs}
                  onChange={(e) => setCosts(e.target.checked)}
                />
                {t("liveShare.includeCosts")}
              </label>
            ) : null}
            {kind === "plan" || kind === "org" ? (
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={people}
                  onChange={(e) => setPeople(e.target.checked)}
                />
                {t("liveShare.includePeople")}
              </label>
            ) : null}
          </div>
          <button
            type="button"
            disabled={!picked}
            onClick={() =>
              void act(async () => {
                const { kind: k, id } = splitSyncKey(picked as SyncKey);
                const token = await createShareLink(team.id, k, id, {
                  includeCosts: k === "plan" && costs,
                  includePeople: k !== "process" && people,
                });
                setMade(shareLinkUrl(token));
              })
            }
            className="rounded-md bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-700 disabled:opacity-40"
          >
            {t("liveShare.make")}
          </button>
          {made ? (
            <div className="flex gap-2">
              <input
                readOnly
                aria-label={t("liveShare.link")}
                value={made}
                onFocus={(event) => event.target.select()}
                className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
              />
              <button
                type="button"
                onClick={() => copy(made)}
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs hover:bg-slate-100"
              >
                {copied === made ? t("teams.copied") : t("teams.copy")}
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <p className="text-slate-500">{t("liveShare.noDocs")}</p>
      )}

      {failed ? (
        <p role="alert" className="rounded-md bg-red-50 px-2.5 py-2 text-xs text-red-800">
          {t("teams.errors.other")}
        </p>
      ) : null}

      <section
        aria-label={t("liveShare.existing")}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto"
      >
        <h3 className="font-semibold text-slate-900">{t("liveShare.existing")}</h3>
        {links === undefined ? <p className="text-slate-500">{t("teams.loading")}</p> : null}
        {links?.length === 0 ? <p className="text-slate-500">{t("liveShare.none")}</p> : null}
        {links?.length ? (
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {links.map((link) => {
              const name = nameOf(link.kind, link.slug);
              return (
                <li key={link.token} className="flex items-center gap-2 px-2.5 py-1.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate">
                      <span className="mr-1.5 rounded bg-slate-100 px-1 text-xs text-slate-600">
                        {t(`app.tabs.${link.kind}`)}
                      </span>
                      {name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {new Date(link.createdAt).toLocaleDateString()}
                      {link.includeCosts ? ` · ${t("liveShare.withCosts")}` : ""}
                      {link.includePeople ? ` · ${t("liveShare.withPeople")}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copy(shareLinkUrl(link.token))}
                    aria-label={t("liveShare.copyOne", { name })}
                    className="rounded-md border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-100"
                  >
                    {copied === shareLinkUrl(link.token) ? t("teams.copied") : t("teams.copy")}
                  </button>
                  {team.role !== "viewer" ? (
                    <button
                      type="button"
                      onClick={() => void act(() => removeShareLink(link.token))}
                      aria-label={t("liveShare.removeOne", { name })}
                      className="rounded-md px-2 py-0.5 text-xs text-red-700 hover:bg-red-50"
                    >
                      {t("liveShare.remove")}
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
    </Dialog>
  );
}
