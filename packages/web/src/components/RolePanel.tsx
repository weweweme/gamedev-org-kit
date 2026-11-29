import { findNode, pickText, teamPath } from "@gamedev-org-kit/core";
import { useCurrentOrg } from "../currentOrg";
import { disciplineColor, disciplineLabel } from "../disciplines";
import { useT } from "../i18n";
import { isCustomRole, useRoles } from "../roles";
import { useView } from "../store";

function RoleLink({ id }: { id: string }) {
  const { lang } = useT();
  const selectRole = useView((s) => s.selectRole);
  const role = useRoles().get(id);
  return (
    <button
      type="button"
      onClick={() => selectRole(id)}
      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs text-slate-700 hover:border-slate-400"
    >
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: disciplineColor(role?.discipline) }}
      />
      {pickText(role?.name, lang) || id}
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      {children}
    </section>
  );
}

export function RolePanel() {
  const { t, lang } = useT();
  const { selectedRoleId, selectedNodeId, selectRole } = useView();
  const { org } = useCurrentOrg();
  const rolesById = useRoles();
  const role = selectedRoleId ? rolesById.get(selectedRoleId) : undefined;
  if (!role) return null;

  const chain = teamPath(role, rolesById);
  const selectedNode = org && selectedNodeId ? findNode(org, selectedNodeId)?.node : undefined;
  const notes = selectedNode?.notes;
  const people = selectedNode?.people ?? [];
  const members = [...rolesById.values()].filter((r) => r.memberOf === role.id);
  const incoming = [...rolesById.values()].filter((r) => r.careerPaths?.includes(role.id));

  return (
    <aside className="flex h-full w-full flex-col overflow-y-auto border-l border-slate-200 bg-slate-50 md:w-96">
      <header className="sticky top-0 flex items-start justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-4">
        <div className="min-w-0">
          <p className="text-xs text-slate-500">
            {chain.map((team) => pickText(team.name, lang)).join(" › ") ||
              disciplineLabel(role.discipline)}
          </p>
          <h2 className="truncate text-lg font-semibold text-slate-900">
            {pickText(role.name, lang)}
          </h2>
          <p className="text-sm text-slate-500">
            {role.name[lang === "ko" ? "en" : "ko"]}
            {role.aliases?.length ? ` · ${role.aliases.join(", ")}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => selectRole(undefined)}
          className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
          aria-label={t("common.close")}
        >
          ✕
        </button>
      </header>

      <div className="space-y-6 px-5 py-5 text-sm text-slate-700">
        <div className="flex items-center gap-2">
          <span
            className="rounded-full px-2.5 py-0.5 text-xs font-medium text-white"
            style={{ backgroundColor: disciplineColor(role.discipline) }}
          >
            {disciplineLabel(role.discipline)}
          </span>
          {role.isGroup ? <span className="text-xs text-slate-500">{t("common.team")}</span> : null}
          {isCustomRole(org, role.id) ? (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200">
              {t("customRoles.badge")}
            </span>
          ) : null}
        </div>

        <p className="leading-relaxed">{pickText(role.summary, lang)}</p>

        {notes ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
            {pickText(notes, lang)}
          </p>
        ) : null}

        {people.length ? (
          <Section title={t("people.inPosition")}>
            <ul className="space-y-1">
              {people.map((person, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: same names can repeat; list is read-only
                <li key={index} className="flex items-baseline gap-2">
                  <span className="font-medium text-slate-800">{person.name}</span>
                  {person.title ? (
                    <span className="text-xs text-slate-500">{person.title}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {role.responsibilities?.length ? (
          <Section title={t("panel.responsibilities")}>
            <ul className="list-disc space-y-1 pl-5">
              {role.responsibilities.map((item) => (
                <li key={pickText(item, lang)}>{pickText(item, lang)}</li>
              ))}
            </ul>
          </Section>
        ) : null}

        {members.length ? (
          <Section title={t("panel.members")}>
            <div className="flex flex-wrap gap-1.5">
              {members.map((member) => (
                <RoleLink key={member.id} id={member.id} />
              ))}
            </div>
          </Section>
        ) : null}

        {role.collaborates?.length ? (
          <Section title={t("panel.collaboration")}>
            <ul className="space-y-2">
              {role.collaborates.map((c) => (
                <li key={c.role} className="space-y-1">
                  <RoleLink id={c.role} />
                  {c.gives ? (
                    <p className="pl-1 text-slate-600">
                      {t("panel.gives", { text: pickText(c.gives, lang) })}
                    </p>
                  ) : null}
                  {c.receives ? (
                    <p className="pl-1 text-slate-600">
                      {t("panel.receives", { text: pickText(c.receives, lang) })}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {role.careerPaths?.length || incoming.length ? (
          <Section title={t("panel.careerPaths")}>
            {incoming.length ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-500">{t("panel.previousRoles")}</span>
                {incoming.map((r) => (
                  <RoleLink key={r.id} id={r.id} />
                ))}
              </div>
            ) : null}
            {role.careerPaths?.length ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-500">{t("panel.nextRoles")}</span>
                {role.careerPaths.map((id) => (
                  <RoleLink key={id} id={id} />
                ))}
              </div>
            ) : null}
          </Section>
        ) : null}

        {role.sources?.length ? (
          <Section title={t("panel.sources")}>
            <ul className="space-y-1 text-xs text-slate-500">
              {role.sources.map((source) => (
                <li key={source.title}>
                  {source.url ? (
                    <a href={source.url} className="underline" target="_blank" rel="noreferrer">
                      {source.title}
                    </a>
                  ) : (
                    source.title
                  )}
                  {source.note ? ` — ${source.note}` : ""}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
      </div>
    </aside>
  );
}
