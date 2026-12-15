import { useCallback, useEffect, useState } from "react";
import {
  createInviteLink,
  LAST_OWNER,
  leaveTeam,
  loadMembers,
  type Member,
  type Role,
  removeMember,
  renameTeam,
  setMemberRole,
  type Team,
  useCloud,
} from "../cloud/cloudStore";
import { useT } from "../i18n";

const ROLES: Role[] = ["owner", "editor", "viewer"];

const errorKind = (e: unknown) =>
  e instanceof Error && e.message === LAST_OWNER ? "lastOwner" : "other";

/** Members, roles, invite links and leaving, for one team. Only owners change things. */
export function TeamDialog({ team, onClose }: { team: Team; onClose: () => void }) {
  const { t } = useT();
  const me = useCloud((state) => state.user?.id);
  const owner = team.role === "owner";
  const [members, setMembers] = useState<Member[] | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [name, setName] = useState(team.name);
  const [inviteRole, setInviteRole] = useState<Exclude<Role, "owner">>("editor");
  const [link, setLink] = useState<string | undefined>();
  const [copied, setCopied] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setMembers(await loadMembers(team.id));
    } catch (e) {
      setError(errorKind(e));
    }
  }, [team.id]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const act = async (run: () => Promise<void>) => {
    setError(undefined);
    try {
      await run();
      await refresh();
    } catch (e) {
      setError(errorKind(e));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/30 p-4 pt-20">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("teams.manageTitle", { name: team.name })}
        className="w-full max-w-md space-y-4 rounded-lg bg-white p-5 text-sm shadow-xl"
      >
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-base font-semibold text-slate-900">
            {t("teams.manageTitle", { name: team.name })}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
          >
            {t("teams.close")}
          </button>
        </div>

        {owner ? (
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim() && name.trim() !== team.name)
                void act(() => renameTeam(team.id, name.trim()));
            }}
          >
            <input
              aria-label={t("teams.name")}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1"
            />
            <button
              type="submit"
              className="rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-100"
            >
              {t("teams.rename")}
            </button>
          </form>
        ) : null}

        <section aria-label={t("teams.members")} className="space-y-2">
          <h3 className="font-semibold text-slate-900">{t("teams.members")}</h3>
          {members ? (
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {members.map((member) => (
                <li key={member.userId} className="flex items-center gap-2 px-2.5 py-1.5">
                  <span className="min-w-0 flex-1 truncate">
                    {member.name ?? t("teams.noName")}
                    {member.userId === me ? (
                      <span className="ml-1 text-xs text-slate-500">{t("teams.me")}</span>
                    ) : null}
                  </span>
                  {owner ? (
                    <select
                      aria-label={t("teams.roleOf", { name: member.name ?? t("teams.noName") })}
                      value={member.role}
                      onChange={(event) =>
                        void act(() =>
                          setMemberRole(team.id, member.userId, event.target.value as Role),
                        )
                      }
                      className="rounded-md border border-slate-300 px-1.5 py-0.5 text-xs"
                    >
                      {ROLES.map((role) => (
                        <option key={role} value={role}>
                          {t(`teams.roles.${role}`)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs text-slate-500">
                      {t(`teams.roles.${member.role}`)}
                    </span>
                  )}
                  {owner && member.userId !== me ? (
                    <button
                      type="button"
                      onClick={() => void act(() => removeMember(team.id, member.userId))}
                      className="rounded-md px-1.5 py-0.5 text-xs text-red-700 hover:bg-red-50"
                    >
                      {t("teams.remove")}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-slate-500">{t("teams.loading")}</p>
          )}
          <p className="text-xs text-slate-500">{t("teams.rolesHelp")}</p>
        </section>

        {owner ? (
          <section aria-label={t("teams.invite")} className="space-y-2">
            <h3 className="font-semibold text-slate-900">{t("teams.invite")}</h3>
            <div className="flex gap-2">
              <select
                aria-label={t("teams.inviteRole")}
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value as Exclude<Role, "owner">)}
                className="rounded-md border border-slate-300 px-2 py-1"
              >
                <option value="editor">{t("teams.roles.editor")}</option>
                <option value="viewer">{t("teams.roles.viewer")}</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  void act(async () => {
                    setCopied(false);
                    setLink(await createInviteLink(team.id, inviteRole));
                  })
                }
                className="rounded-md bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-700"
              >
                {t("teams.makeLink")}
              </button>
            </div>
            {link ? (
              <div className="flex gap-2">
                <input
                  readOnly
                  aria-label={t("teams.link")}
                  value={link}
                  onFocus={(event) => event.target.select()}
                  className="min-w-0 flex-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    void navigator.clipboard?.writeText(link).then(() => setCopied(true))
                  }
                  className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
                >
                  {copied ? t("teams.copied") : t("teams.copy")}
                </button>
              </div>
            ) : null}
            <p className="text-xs text-slate-500">{t("teams.inviteHelp")}</p>
          </section>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-md bg-red-50 px-2.5 py-2 text-xs text-red-800">
            {t(`teams.errors.${error}`)}
          </p>
        ) : null}

        <div className="flex justify-end border-t border-slate-100 pt-3">
          {confirmLeave ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-600">{t("teams.leaveConfirm")}</span>
              <button
                type="button"
                onClick={() => void act(() => leaveTeam(team.id))}
                className="rounded-md bg-red-600 px-3 py-1 text-white hover:bg-red-700"
              >
                {t("teams.leaveYes")}
              </button>
              <button
                type="button"
                onClick={() => setConfirmLeave(false)}
                className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
              >
                {t("teams.cancel")}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmLeave(true)}
              className="rounded-md px-2 py-1 text-red-700 hover:bg-red-50"
            >
              {t("teams.leave")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
