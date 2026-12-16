import {
  addPhaseTasks,
  type PlanProgressReport,
  pickText,
  removePhaseTask,
  setPhaseDone,
  updatePhaseTask,
} from "@gamedev-org-kit/core";
import type { Org, OrgNode, Plan, Process, Role, WorkStatus } from "@gamedev-org-kit/schema";
import { type FormEvent, useMemo, useState } from "react";
import { useT } from "../../i18n";
import { inputClass } from "../fields";
import { nodeName } from "./resolve";

const STATUSES: WorkStatus[] = ["todo", "doing", "done"];
const STATUS_TONE: Record<WorkStatus, string> = {
  todo: "border-slate-200 bg-white text-slate-700",
  doing: "border-indigo-200 bg-indigo-50 text-indigo-800",
  done: "border-emerald-200 bg-emerald-50 text-emerald-800",
};
// Field look without its colors, so a tone can set them (classes do not override by order).
const field = inputClass
  .replace("w-full ", "")
  .replace(" border-slate-200 bg-white", "")
  .replace(" text-slate-800", "");
const plain = "border-slate-200 bg-white text-slate-800";
const select = `${field} ${plain}`;

/** Work items per phase: what to do, who owns it, how far along it is. */
export function PhaseTasks({
  plan,
  process,
  org,
  roles,
  report,
  edit,
}: {
  plan: Plan;
  process: Process;
  org: Org | undefined;
  roles: ReadonlyMap<string, Role>;
  report: PlanProgressReport;
  edit: (change: (p: Plan) => Plan) => void;
}) {
  const { t, lang } = useT();
  const [owner, setOwner] = useState("");
  // Running phases start open; after that the reader decides (finishing one keeps it open).
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const owners = useMemo(() => {
    const list: { id: string; name: string }[] = [];
    const walk = (nodes: OrgNode[]) => {
      for (const node of nodes) {
        const people = (node.people ?? []).map((p) => p.name).join(", ");
        const name = nodeName(node, roles, lang);
        list.push({ id: node.id, name: people ? `${name} · ${people}` : name });
        walk(node.children ?? []);
      }
    };
    walk(org?.nodes ?? []);
    return list;
  }, [org, roles, lang]);
  const ownerName = (id: string | undefined) =>
    id ? (owners.find((o) => o.id === id)?.name ?? id) : "";
  const tasks = plan.progress?.tasks ?? [];
  const late = (task: (typeof tasks)[number]) =>
    task.status !== "done" && !!task.due && task.due < report.today;
  const used = owners.filter((o) => tasks.some((task) => task.owner === o.id));
  const phases = report.phases.filter((phase) => phase.status !== "no-time");

  return (
    <section
      aria-label={t("progress.tasks.title")}
      className="rounded-xl border border-slate-200 bg-white px-4 py-3"
    >
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800">
          {t("progress.tasks.title")}
          {report.tasks.total ? (
            <span className="ml-2 font-normal text-slate-500">
              {t("progress.tasks.count", { done: report.tasks.done, total: report.tasks.total })}
            </span>
          ) : null}
        </h3>
        {used.length ? (
          <select
            aria-label={t("progress.tasks.filter")}
            value={owner}
            onChange={(event) => setOwner(event.target.value)}
            className={`${select} max-w-full`}
          >
            <option value="">{t("progress.tasks.filterAll")}</option>
            {used.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      <p className="mb-2 text-xs text-slate-500">{t("progress.tasks.explain")}</p>
      <div className="space-y-2">
        {phases.map((phase) => {
          const info = process.phases.find((p) => p.id === phase.phaseId);
          const name = pickText(info?.name, lang) || phase.phaseId;
          const mine = tasks.filter((task) => task.phase === phase.phaseId);
          const shown = owner ? mine.filter((task) => task.owner === owner) : mine;
          const titles = new Set(mine.map((task) => task.title));
          const suggested = (info?.deliverables ?? [])
            .map((d) => pickText(d, lang))
            .filter((title) => title && !titles.has(title));
          const { total, done } = phase.tasks;
          const active = phase.status === "in-progress" || phase.status === "overdue";
          return (
            <details
              key={phase.phaseId}
              open={opened[phase.phaseId] ?? active}
              onToggle={(event) => {
                const open = event.currentTarget.open;
                setOpened((all) => ({ ...all, [phase.phaseId]: open }));
              }}
              className="rounded-lg border border-slate-200"
            >
              <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <span className="font-medium text-slate-800">{name}</span>
                <span className="text-xs text-slate-500">
                  {total ? t("progress.tasks.count", { done, total }) : t("progress.tasks.none")}
                </span>
                {phase.tasks.late ? (
                  <span className="rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-800">
                    {t("progress.tasks.lateCount", { count: phase.tasks.late })}
                  </span>
                ) : null}
                {total ? (
                  <span
                    aria-hidden
                    className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"
                  >
                    <span
                      className="block h-full rounded-full bg-emerald-500"
                      style={{ width: `${(done / total) * 100}%` }}
                    />
                  </span>
                ) : null}
              </summary>
              <div className="space-y-2 border-t border-slate-100 px-3 py-2">
                {total && done === total && phase.status !== "done" ? (
                  <p className="flex flex-wrap items-center gap-2 rounded-md bg-emerald-50 px-2.5 py-1.5 text-sm text-emerald-900">
                    {t("progress.tasks.allDone")}
                    <button
                      type="button"
                      onClick={() => edit((p) => setPhaseDone(p, phase.phaseId, report.today))}
                      className="rounded-md border border-emerald-300 bg-white px-2 py-0.5 text-xs font-medium hover:bg-emerald-100"
                    >
                      {t("progress.tasks.markDone", { date: report.today })}
                    </button>
                  </p>
                ) : null}
                {shown.length ? (
                  <ul className="space-y-1.5">
                    {shown.map((task) => (
                      <li
                        key={task.id}
                        className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-1.5 sm:border-0 sm:pb-0"
                      >
                        <select
                          aria-label={t("progress.tasks.statusOf", { title: task.title })}
                          value={task.status}
                          onChange={(event) =>
                            edit((p) =>
                              updatePhaseTask(p, task.id, {
                                status: event.target.value as WorkStatus,
                              }),
                            )
                          }
                          className={`${field} w-24 ${STATUS_TONE[task.status]}`}
                        >
                          {STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {t(`progress.tasks.status.${status}`)}
                            </option>
                          ))}
                        </select>
                        <input
                          key={task.title}
                          aria-label={t("progress.tasks.titleOf", { title: task.title })}
                          defaultValue={task.title}
                          maxLength={200}
                          onBlur={(event) => {
                            const title = event.target.value.trim();
                            if (title && title !== task.title)
                              edit((p) => updatePhaseTask(p, task.id, { title }));
                            else event.target.value = task.title;
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") event.currentTarget.blur();
                          }}
                          className={`${field} order-first min-w-0 basis-full border-slate-200 bg-white sm:order-none sm:basis-0 sm:flex-1 ${task.status === "done" ? "text-slate-400 line-through" : "text-slate-800"}`}
                        />
                        <input
                          type="date"
                          aria-label={t("progress.tasks.dueOf", { title: task.title })}
                          title={late(task) ? t("progress.tasks.late") : undefined}
                          value={task.due ?? ""}
                          onChange={(event) =>
                            edit((p) =>
                              updatePhaseTask(p, task.id, { due: event.target.value || undefined }),
                            )
                          }
                          className={`${field} min-w-0 flex-1 sm:w-36 sm:flex-none ${late(task) ? "border-red-300 bg-red-50 text-red-800" : plain}`}
                        />
                        <OwnerSelect
                          className="order-last basis-full sm:order-none sm:basis-auto"
                          label={t("progress.tasks.ownerOf", { title: task.title })}
                          owners={owners}
                          value={task.owner}
                          missing={ownerName(task.owner)}
                          onChange={(id) => edit((p) => updatePhaseTask(p, task.id, { owner: id }))}
                        />
                        <button
                          type="button"
                          aria-label={t("progress.tasks.remove", { title: task.title })}
                          onClick={() => edit((p) => removePhaseTask(p, task.id))}
                          className="rounded-md px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <NewTask
                  phase={name}
                  owners={owners}
                  defaultOwner={owner || undefined}
                  onAdd={(title, id) => edit((p) => addPhaseTasks(p, phase.phaseId, [title], id))}
                />
                {suggested.length ? (
                  <button
                    type="button"
                    onClick={() => edit((p) => addPhaseTasks(p, phase.phaseId, suggested))}
                    className="text-xs text-indigo-700 hover:underline"
                  >
                    {t("progress.tasks.fromProcess", { count: suggested.length })}
                  </button>
                ) : null}
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}

function OwnerSelect({
  className = "",
  label,
  owners,
  value,
  missing,
  onChange,
}: {
  className?: string;
  label: string;
  owners: { id: string; name: string }[];
  value: string | undefined;
  /** Shown for an owner no longer in the chart. */
  missing?: string;
  onChange: (id: string | undefined) => void;
}) {
  const { t } = useT();
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value || undefined)}
      className={`${select} min-w-0 flex-1 sm:w-40 sm:flex-none ${className}`}
    >
      <option value="">{t("progress.tasks.noOwner")}</option>
      {value && !owners.some((o) => o.id === value) ? (
        <option value={value}>{missing || value}</option>
      ) : null}
      {owners.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );
}

function NewTask({
  phase,
  owners,
  defaultOwner,
  onAdd,
}: {
  phase: string;
  owners: { id: string; name: string }[];
  defaultOwner: string | undefined;
  onAdd: (title: string, owner: string | undefined) => void;
}) {
  const { t } = useT();
  const [title, setTitle] = useState("");
  // null until picked: follows the owner filter; "No owner" is a pick of its own.
  const [picked, setPicked] = useState<string | undefined | null>(null);
  const owner = picked === null ? defaultOwner : picked;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    onAdd(title, owner);
    setTitle("");
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-1.5">
      <input
        aria-label={t("progress.tasks.newTitle", { phase })}
        placeholder={t("progress.tasks.placeholder")}
        value={title}
        maxLength={200}
        onChange={(event) => setTitle(event.target.value)}
        className={`${select} min-w-0 basis-full sm:basis-0 sm:flex-1`}
      />
      <OwnerSelect
        label={t("progress.tasks.newOwner", { phase })}
        owners={owners}
        value={owner}
        onChange={setPicked}
      />
      <button
        type="submit"
        disabled={!title.trim()}
        className="rounded-md border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40"
      >
        {t("progress.tasks.add")}
      </button>
    </form>
  );
}
