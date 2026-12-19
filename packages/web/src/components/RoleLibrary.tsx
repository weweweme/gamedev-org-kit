import {
  buildTeamTree,
  isInTeam,
  pickText,
  roleMatches,
  type TeamTreeNode,
  teamPath,
} from "@gamedev-org-kit/core";
import type { Discipline, Role } from "@gamedev-org-kit/schema";
import { useMemo } from "react";
import { compareRoles, roles, rolesById } from "../data";
import { disciplineColor, disciplineLabel, disciplines, disciplineTextColor } from "../disciplines";
import { useT } from "../i18n";
import { NO_TEAM, useView } from "../store";

const sortedRoles = [...roles].sort(compareRoles);
const teamTree = buildTeamTree(sortedRoles);
const individualRoles = sortedRoles.filter((role) => !role.isGroup);
const noTeamCount = individualRoles.filter((role) => !role.memberOf).length;

/** Teams in depth-first order, so sections follow the sidebar. */
function flattenTeams(nodes: TeamTreeNode[]): Role[] {
  return nodes.flatMap((node) => [node.team, ...flattenTeams(node.children)]);
}
const teamOrder = flattenTeams(teamTree);

function TeamItem({ node, depth }: { node: TeamTreeNode; depth: number }) {
  const { lang } = useT();
  const { libraryTeamId, setLibraryTeam } = useView();
  const active = libraryTeamId === node.team.id;
  return (
    <li>
      <button
        type="button"
        onClick={() => setLibraryTeam(active ? undefined : node.team.id)}
        className={[
          "flex w-full items-center gap-2 rounded-md py-1 pr-2 text-left text-sm",
          active ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100",
        ].join(" ")}
        style={{ paddingLeft: 8 + depth * 14 }}
      >
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: disciplineColor(node.team.discipline) }}
        />
        <span className="flex-1 truncate">{pickText(node.team.name, lang)}</span>
        <span className={`text-xs ${active ? "text-slate-300" : "text-slate-500"}`}>
          {node.totalMemberCount}
        </span>
      </button>
      {node.children.length > 0 ? (
        <ul>
          {node.children.map((child) => (
            <TeamItem key={child.team.id} node={child} depth={depth + 1} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function RoleCard({ role }: { role: Role }) {
  const { t, lang } = useT();
  const { selectedRoleId, selectRole } = useView();
  const color = disciplineColor(role.discipline);
  const selected = selectedRoleId === role.id;
  const next = (role.careerPaths ?? []).map((id) => pickText(rolesById.get(id)?.name, lang));

  return (
    <button
      type="button"
      onClick={() => selectRole(role.id)}
      className={[
        "flex h-full flex-col gap-2 overflow-hidden rounded-xl border bg-white p-4 text-left shadow-sm transition hover:shadow-md",
        selected ? "ring-2 ring-offset-1" : "",
      ].join(" ")}
      style={{
        borderColor: selected ? color : "#e2e8f0",
        borderTopColor: color,
        borderTopWidth: 3,
        ["--tw-ring-color" as string]: color,
      }}
    >
      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <h3 className="truncate text-base font-semibold text-slate-900">
            {pickText(role.name, lang)}
          </h3>
          <span
            className="shrink-0 text-xs font-medium"
            style={{ color: disciplineTextColor(role.discipline) }}
          >
            {disciplineLabel(role.discipline)}
          </span>
        </div>
        <p className="truncate text-xs text-slate-500">{role.name[lang === "ko" ? "en" : "ko"]}</p>
      </div>
      <p className="line-clamp-2 text-sm leading-relaxed text-slate-600">
        {pickText(role.summary, lang)}
      </p>
      <div className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-slate-500">
        {role.collaborates?.length ? (
          <span>{t("library.collaborations", { count: role.collaborates.length })}</span>
        ) : null}
        {next.length ? (
          <span className="truncate">{t("library.nextRoles", { names: next.join(", ") })}</span>
        ) : null}
      </div>
    </button>
  );
}

export function RoleLibrary() {
  const { t, lang } = useT();
  const {
    libraryQuery,
    libraryTeamId,
    libraryDisciplines,
    setLibraryQuery,
    setLibraryTeam,
    toggleLibraryDiscipline,
    clearLibraryFilters,
    selectRole,
  } = useView();

  const filtered = useMemo(
    () =>
      individualRoles.filter(
        (role) =>
          roleMatches(role, libraryQuery) &&
          (libraryDisciplines.size === 0 || libraryDisciplines.has(role.discipline)) &&
          (libraryTeamId === undefined ||
            (libraryTeamId === NO_TEAM
              ? !role.memberOf
              : isInTeam(role, libraryTeamId, rolesById))),
      ),
    [libraryQuery, libraryDisciplines, libraryTeamId],
  );

  const sections = useMemo(() => {
    const byTeam = new Map<string, Role[]>();
    for (const role of filtered) {
      const key = role.memberOf ?? NO_TEAM;
      byTeam.set(key, [...(byTeam.get(key) ?? []), role]);
    }
    const ordered = teamOrder
      .filter((team) => byTeam.has(team.id))
      .map((team) => ({ id: team.id, team, roles: byTeam.get(team.id) ?? [] }));
    const loose = byTeam.get(NO_TEAM);
    if (loose) ordered.push({ id: NO_TEAM, team: undefined as unknown as Role, roles: loose });
    return ordered;
  }, [filtered]);

  const disciplineCounts = useMemo(() => {
    const counts = new Map<Discipline, number>();
    for (const role of individualRoles)
      counts.set(role.discipline, (counts.get(role.discipline) ?? 0) + 1);
    return counts;
  }, []);

  const hasFilters =
    libraryQuery.trim() !== "" || libraryTeamId !== undefined || libraryDisciplines.size > 0;

  return (
    <div className="flex h-full min-h-0">
      <nav className="hidden w-64 shrink-0 overflow-y-auto border-r border-slate-200 bg-white px-3 py-4 md:block">
        <button
          type="button"
          onClick={() => setLibraryTeam(undefined)}
          className={[
            "flex w-full items-center justify-between rounded-md px-2 py-1 text-sm",
            libraryTeamId === undefined
              ? "bg-slate-900 text-white"
              : "text-slate-700 hover:bg-slate-100",
          ].join(" ")}
        >
          <span>{t("library.allRoles")}</span>
          <span className="text-xs opacity-70">{individualRoles.length}</span>
        </button>
        <h2 className="mt-4 mb-1 px-2 text-xs font-semibold text-slate-500">
          {t("library.teams")}
        </h2>
        <ul className="space-y-0.5">
          {teamTree.map((node) => (
            <TeamItem key={node.team.id} node={node} depth={0} />
          ))}
          {noTeamCount > 0 ? (
            <li>
              <button
                type="button"
                onClick={() => setLibraryTeam(libraryTeamId === NO_TEAM ? undefined : NO_TEAM)}
                className={[
                  "flex w-full items-center gap-2 rounded-md py-1 pr-2 pl-2 text-left text-sm",
                  libraryTeamId === NO_TEAM
                    ? "bg-slate-900 text-white"
                    : "text-slate-700 hover:bg-slate-100",
                ].join(" ")}
              >
                <span className="h-2 w-2 shrink-0 rounded-full bg-slate-300" />
                <span className="flex-1 truncate">{t("library.noTeam")}</span>
                <span className="text-xs opacity-70">{noTeamCount}</span>
              </button>
            </li>
          ) : null}
        </ul>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="space-y-3 border-b border-slate-200 bg-white px-6 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={libraryQuery}
              onChange={(e) => setLibraryQuery(e.target.value)}
              placeholder={t("library.searchPlaceholder")}
              aria-label={t("library.searchLabel")}
              className="w-72 rounded-md border border-slate-200 px-3 py-1.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
            />
            <span className="text-sm text-slate-500">
              {t("library.roleCount", { count: filtered.length })}
            </span>
            {hasFilters ? (
              <button
                type="button"
                onClick={clearLibraryFilters}
                className="text-sm text-slate-600 underline hover:text-slate-900"
              >
                {t("library.clearFilters")}
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(disciplines) as Discipline[])
              .filter((d) => disciplineCounts.has(d))
              .map((d) => {
                const active = libraryDisciplines.has(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleLibraryDiscipline(d)}
                    aria-pressed={active}
                    className={[
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs",
                      active
                        ? "font-medium text-white"
                        : "border-slate-200 text-slate-600 hover:border-slate-400",
                    ].join(" ")}
                    style={
                      active
                        ? {
                            backgroundColor: disciplines[d].color,
                            borderColor: disciplines[d].color,
                          }
                        : undefined
                    }
                  >
                    {!active ? (
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: disciplines[d].color }}
                      />
                    ) : null}
                    {disciplineLabel(d)}
                    <span className={active ? "text-white/80" : "text-slate-500"}>
                      {disciplineCounts.get(d)}
                    </span>
                  </button>
                );
              })}
          </div>
        </div>

        <div className="flex-1 space-y-8 overflow-y-auto bg-slate-50 px-6 py-6">
          {sections.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-500">{t("library.empty")}</p>
          ) : (
            sections.map(({ id, team, roles: sectionRoles }) => (
              <section key={id} className="space-y-3">
                <header className="flex items-baseline gap-2">
                  {id === NO_TEAM ? (
                    <h2 className="text-sm font-semibold text-slate-700">{t("library.noTeam")}</h2>
                  ) : (
                    <button
                      type="button"
                      onClick={() => selectRole(team.id)}
                      className="text-sm font-semibold text-slate-700 hover:underline"
                    >
                      {[...teamPath(team, rolesById), team]
                        .map((t) => pickText(t.name, lang))
                        .join(" › ")}
                    </button>
                  )}
                  <span className="text-xs text-slate-500">{sectionRoles.length}</span>
                </header>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {sectionRoles.map((role) => (
                    <RoleCard key={role.id} role={role} />
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
