import { pickText } from "@gamedev-org-kit/core";
import type { Role } from "@gamedev-org-kit/schema";
import { orgs, rolesById } from "../data";
import { disciplineColor, disciplineLabel } from "../disciplines";
import { useView } from "../store";

function teamChain(role: Role): Role[] {
  const chain: Role[] = [];
  const seen = new Set<string>([role.id]);
  let current = role.memberOf ? rolesById.get(role.memberOf) : undefined;
  while (current && !seen.has(current.id)) {
    chain.unshift(current);
    seen.add(current.id);
    current = current.memberOf ? rolesById.get(current.memberOf) : undefined;
  }
  return chain;
}

function findNodeNotes(nodeId: string | undefined, orgId: string) {
  if (!nodeId) return undefined;
  const org = orgs.find((o) => o.id === orgId);
  const stack = [...(org?.nodes ?? [])];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) break;
    if (node.id === nodeId) return node.notes;
    stack.push(...(node.children ?? []));
  }
  return undefined;
}

function RoleLink({ id }: { id: string }) {
  const selectRole = useView((s) => s.selectRole);
  const role = rolesById.get(id);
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
      {pickText(role?.name, "ko") || id}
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
  const { selectedRoleId, selectedNodeId, orgId, selectRole } = useView();
  const role = selectedRoleId ? rolesById.get(selectedRoleId) : undefined;
  if (!role) return null;

  const chain = teamChain(role);
  const notes = findNodeNotes(selectedNodeId, orgId);
  const members = [...rolesById.values()].filter((r) => r.memberOf === role.id);
  const incoming = [...rolesById.values()].filter((r) => r.careerPaths?.includes(role.id));

  return (
    <aside className="flex h-full w-full flex-col overflow-y-auto border-l border-slate-200 bg-slate-50 md:w-96">
      <header className="sticky top-0 flex items-start justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-4">
        <div className="min-w-0">
          <p className="text-xs text-slate-500">
            {chain.map((team) => pickText(team.name, "ko")).join(" › ") ||
              disciplineLabel(role.discipline)}
          </p>
          <h2 className="truncate text-lg font-semibold text-slate-900">
            {pickText(role.name, "ko")}
          </h2>
          <p className="text-sm text-slate-500">
            {role.name.en}
            {role.aliases?.length ? ` · ${role.aliases.join(", ")}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => selectRole(undefined)}
          className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
          aria-label="닫기"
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
          {role.isGroup ? <span className="text-xs text-slate-500">팀</span> : null}
        </div>

        <p className="leading-relaxed">{pickText(role.summary, "ko")}</p>

        {notes ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
            {pickText(notes, "ko")}
          </p>
        ) : null}

        {role.responsibilities?.length ? (
          <Section title="주요 업무">
            <ul className="list-disc space-y-1 pl-5">
              {role.responsibilities.map((item) => (
                <li key={pickText(item, "ko")}>{pickText(item, "ko")}</li>
              ))}
            </ul>
          </Section>
        ) : null}

        {members.length ? (
          <Section title="구성">
            <div className="flex flex-wrap gap-1.5">
              {members.map((member) => (
                <RoleLink key={member.id} id={member.id} />
              ))}
            </div>
          </Section>
        ) : null}

        {role.collaborates?.length ? (
          <Section title="협업">
            <ul className="space-y-2">
              {role.collaborates.map((c) => (
                <li key={c.role} className="space-y-1">
                  <RoleLink id={c.role} />
                  {c.gives ? (
                    <p className="pl-1 text-slate-600">→ 전달: {pickText(c.gives, "ko")}</p>
                  ) : null}
                  {c.receives ? (
                    <p className="pl-1 text-slate-600">← 받음: {pickText(c.receives, "ko")}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {role.careerPaths?.length || incoming.length ? (
          <Section title="커리어 경로">
            {incoming.length ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-500">이전 직무</span>
                {incoming.map((r) => (
                  <RoleLink key={r.id} id={r.id} />
                ))}
              </div>
            ) : null}
            {role.careerPaths?.length ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-500">다음 직무</span>
                {role.careerPaths.map((id) => (
                  <RoleLink key={id} id={id} />
                ))}
              </div>
            ) : null}
          </Section>
        ) : null}

        {role.sources?.length ? (
          <Section title="출처">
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
