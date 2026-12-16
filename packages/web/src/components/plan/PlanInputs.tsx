import {
  addListItem,
  type PlanResult,
  pickText,
  removeListItem,
  setPhaseDuration,
  setRate,
  setRateForRole,
  updateListItem,
} from "@gamedev-org-kit/core";
import type { Org, Plan, Process, Role } from "@gamedev-org-kit/schema";
import type { ReactNode } from "react";
import { genreTemplates, processes, sizeTemplates } from "../../data";
import { useDocs } from "../../docStore";
import { useT } from "../../i18n";
import { usePlans } from "../../planStore";
import { useProcessDocs } from "../../processDocStore";
import { Field, inputClass, setText } from "../fields";
import { MoneyInput } from "./MoneyInput";
import { formatMonth } from "./money";
import { PhaseDurationField, phaseSpan } from "./PhaseDurationField";
import { nodeName } from "./resolve";

/** inputClass without its full width, for fields sized next to others. */
const fieldClass = inputClass.replace("w-full ", "");

const smallButton =
  "rounded-md border border-dashed border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100";
const removeButton =
  "shrink-0 rounded-md px-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700";

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-b border-slate-200 px-5 py-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
        {hint ? <p className="mt-0.5 text-xs text-slate-500">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Org chart picker: size and genre templates, then the user's own charts. */
export function OrgSelect({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (id: string) => void;
  label: string;
}) {
  const { t, lang } = useT();
  const docs = Object.values(useDocs((s) => s.docs));
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={inputClass}
    >
      {docs.length ? (
        <optgroup label={t("doc.myCharts")}>
          {docs.map((o) => (
            <option key={o.id} value={o.id}>
              {pickText(o.name, lang)}
            </option>
          ))}
        </optgroup>
      ) : null}
      <optgroup label={t("doc.sizeTemplates")}>
        {sizeTemplates.map((o) => (
          <option key={o.id} value={o.id}>
            {pickText(o.name, lang)}
          </option>
        ))}
      </optgroup>
      <optgroup label={t("doc.genreTemplates")}>
        {genreTemplates.map((o) => (
          <option key={o.id} value={o.id}>
            {pickText(o.name, lang)}
          </option>
        ))}
      </optgroup>
    </select>
  );
}

export function ProcessSelect({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (id: string) => void;
  label: string;
}) {
  const { t, lang } = useT();
  const docs = Object.values(useProcessDocs((s) => s.docs));
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={inputClass}
    >
      {docs.length ? (
        <optgroup label={t("processDoc.myProcesses")}>
          {docs.map((p) => (
            <option key={p.id} value={p.id}>
              {pickText(p.name, lang)}
            </option>
          ))}
        </optgroup>
      ) : null}
      <optgroup label={t("doc.templates")}>
        {processes.map((p) => (
          <option key={p.id} value={p.id}>
            {pickText(p.name, lang)}
          </option>
        ))}
      </optgroup>
    </select>
  );
}

/** Everything the user types into a plan, top to bottom in the left column. */
export function PlanInputs({
  plan,
  org,
  process,
  roles,
  result,
  hideCosts = false,
}: {
  plan: Plan;
  org: Org | undefined;
  process: Process | undefined;
  roles: ReadonlyMap<string, Role>;
  result: PlanResult | undefined;
  /** A plan shared without its costs: leave out every money section. */
  hideCosts?: boolean;
}) {
  const { t, lang } = useT();
  const apply = usePlans((s) => s.apply);
  const edit = (change: (p: Plan) => Plan) => apply(plan.id, change);
  const entries = new Map(plan.phases.map((entry) => [entry.phase, entry]));
  const roleRate = new Map((plan.roleRates ?? []).map((r) => [r.role, r.monthly]));
  const nodeRate = new Map((plan.nodeRates ?? []).map((r) => [r.node, r.monthly]));
  const phaseInfo = new Map(result?.phases.map((p) => [p.phaseId, p]));
  const phaseName = (id: string) =>
    pickText(process?.phases.find((p) => p.id === id)?.name, lang) || id;

  const nodes = new Map<string, Org["nodes"][number]>();
  const walk = (list: Org["nodes"]) => {
    for (const node of list) {
      nodes.set(node.id, node);
      walk(node.children ?? []);
    }
  };
  walk(org?.nodes ?? []);
  const staff = result?.staff.filter((s) => !s.optional) ?? [];
  const optional = result?.staff.filter((s) => s.optional) ?? [];
  const sameRole = (roleId: string) =>
    staff.filter((s) => s.roleId === roleId).map((s) => s.nodeId);
  const contracts = (plan.contracts ?? []).map((contract, index) => ({ contract, index }));

  return (
    <div>
      <Section title={t("plan.basics.title")}>
        <Field label={t("plan.basics.name")}>
          <input
            aria-label={t("plan.basics.name")}
            value={pickText(plan.name, lang)}
            onChange={(e) => edit((p) => ({ ...p, name: setText(p.name, lang, e.target.value) }))}
            className={inputClass}
          />
        </Field>
        <Field label={t("plan.basics.org")}>
          <OrgSelect
            label={t("plan.basics.org")}
            value={plan.org}
            onChange={(id) => edit((p) => ({ ...p, org: id }))}
          />
        </Field>
        <Field label={t("plan.basics.process")}>
          <ProcessSelect
            label={t("plan.basics.process")}
            value={plan.process}
            onChange={(id) => edit((p) => ({ ...p, process: id }))}
          />
        </Field>
        <Field label={t("plan.basics.start")}>
          <input
            type="month"
            aria-label={t("plan.basics.start")}
            value={plan.start}
            onChange={(e) => {
              const start = e.target.value;
              if (/^\d{4}-\d{2}$/.test(start)) edit((p) => ({ ...p, start }));
            }}
            className={inputClass}
          />
        </Field>
      </Section>

      <Section title={t("plan.phases.title")} hint={t("plan.phases.hint")}>
        {process?.concurrent ? (
          <div className="space-y-2">
            <p className="rounded-md bg-slate-50 px-2.5 py-2 text-xs text-slate-600">
              {t("plan.phases.concurrent", {
                phases: process.phases.map((phase) => pickText(phase.name, lang)).join(", "),
              })}
            </p>
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-sm text-slate-800">{t("plan.phases.span")}</div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {phaseSpan(result?.phases[0]) ?? t("plan.phases.skipped")}
                </div>
              </div>
              <PhaseDurationField
                name={t("plan.phases.span")}
                entry={entries.get(process.phases[0]?.id ?? "")}
                repeats
                onChange={(duration) =>
                  edit((p) =>
                    process.phases.reduce(
                      (acc, phase) => setPhaseDuration(acc, phase.id, duration),
                      p,
                    ),
                  )
                }
              />
            </div>
          </div>
        ) : (
          <ul className="space-y-2">
            {process?.phases.map((phase) => {
              const name = pickText(phase.name, lang);
              return (
                <li key={phase.id} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-slate-800">
                      {name}
                      {phase.repeats ? (
                        <span
                          className="ml-1 text-xs text-slate-400"
                          title={t("plan.phases.repeats")}
                        >
                          ↻
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {phaseSpan(phaseInfo.get(phase.id)) ?? t("plan.phases.skipped")}
                    </div>
                  </div>
                  <PhaseDurationField
                    name={name}
                    entry={entries.get(phase.id)}
                    repeats={phase.repeats ?? false}
                    onChange={(duration) => edit((p) => setPhaseDuration(p, phase.id, duration))}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {hideCosts ? null : (
        <>
          <Section title={t("plan.staff.title")} hint={t("plan.staff.hint")}>
            <ul className="space-y-3">
              {staff.map((s) => {
                const node = nodes.get(s.nodeId);
                const own = nodeRate.get(s.nodeId);
                const fromRole = roleRate.get(s.roleId);
                const others = sameRole(s.roleId);
                const name = nodeName(node, roles, lang);
                return (
                  <li key={s.nodeId} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm text-slate-800">
                        {name}
                        {s.people > 1 ? (
                          <span className="ml-1 text-xs text-slate-500">×{s.people}</span>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-xs text-slate-500 tabular-nums">
                        {s.joins ? t("plan.staff.joins", { month: formatMonth(s.joins) }) : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MoneyInput
                        label={t("plan.staff.rate", { name })}
                        value={own ?? fromRole}
                        placeholder={t("plan.staff.ratePlaceholder")}
                        onChange={(value) => edit((p) => setRate(p, { node: s.nodeId }, value))}
                      />
                      {own !== undefined && others.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => edit((p) => setRateForRole(p, s.roleId, others, own))}
                          className="shrink-0 rounded-md px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
                        >
                          {t("plan.staff.applyRole", { count: others.length })}
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Section>

          <Section title={t("plan.contract.title")} hint={t("plan.contract.hint")}>
            {optional.length === 0 ? (
              <p className="text-xs text-slate-500">{t("plan.contract.none")}</p>
            ) : (
              <ul className="space-y-4">
                {optional.map((s) => {
                  const node = nodes.get(s.nodeId);
                  const name = nodeName(node, roles, lang);
                  const mine = contracts.filter(({ contract }) => contract.node === s.nodeId);
                  return (
                    <li key={s.nodeId} className="space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm text-slate-800">{name}</span>
                        <span className="shrink-0 text-xs text-slate-500">
                          {s.phases.length
                            ? s.phases.map(phaseName).join(", ")
                            : t("plan.contract.noPhase")}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <span className="w-16 shrink-0">{t("plan.contract.monthly")}</span>
                        <MoneyInput
                          label={t("plan.staff.rate", { name })}
                          value={nodeRate.get(s.nodeId) ?? roleRate.get(s.roleId)}
                          placeholder={t("plan.contract.monthlyPlaceholder")}
                          onChange={(value) => edit((p) => setRate(p, { node: s.nodeId }, value))}
                        />
                      </div>
                      {mine.map(({ contract, index }) => (
                        <div key={index} className="flex items-center gap-2 text-xs text-slate-600">
                          <select
                            aria-label={t("plan.contract.phase", { name })}
                            value={contract.phase}
                            onChange={(e) =>
                              edit((p) =>
                                updateListItem(p, "contracts", index, { phase: e.target.value }),
                              )
                            }
                            className={`${fieldClass} w-32 shrink-0`}
                          >
                            {process?.phases.map((phase) => (
                              <option key={phase.id} value={phase.id}>
                                {pickText(phase.name, lang)}
                              </option>
                            ))}
                          </select>
                          <MoneyInput
                            label={t("plan.contract.amount", { name })}
                            value={contract.amount}
                            onChange={(value) =>
                              edit((p) =>
                                updateListItem(p, "contracts", index, { amount: value ?? 0 }),
                              )
                            }
                          />
                          <button
                            type="button"
                            onClick={() => edit((p) => removeListItem(p, "contracts", index))}
                            className={removeButton}
                            aria-label={t("plan.remove")}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        className={smallButton}
                        onClick={() =>
                          edit((p) =>
                            addListItem(p, "contracts", {
                              node: s.nodeId,
                              phase: s.phases[0] ?? process?.phases[0]?.id ?? "",
                              amount: 0,
                            }),
                          )
                        }
                      >
                        {t("plan.contract.add")}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section title={t("plan.fixed.title")} hint={t("plan.fixed.hint")}>
            <ul className="space-y-2">
              {(plan.fixedCosts ?? []).map((cost, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id and keep their order
                <li key={index} className="flex items-center gap-2">
                  <input
                    aria-label={t("plan.fixed.name")}
                    value={cost.name}
                    onChange={(e) =>
                      edit((p) => updateListItem(p, "fixedCosts", index, { name: e.target.value }))
                    }
                    className={`${fieldClass} min-w-0 flex-1`}
                  />
                  <MoneyInput
                    label={t("plan.fixed.monthly", { name: cost.name })}
                    value={cost.monthly}
                    className="w-36"
                    onChange={(value) =>
                      edit((p) => updateListItem(p, "fixedCosts", index, { monthly: value ?? 0 }))
                    }
                  />
                  <button
                    type="button"
                    onClick={() => edit((p) => removeListItem(p, "fixedCosts", index))}
                    className={removeButton}
                    aria-label={t("plan.remove")}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className={smallButton}
              onClick={() =>
                edit((p) =>
                  addListItem(p, "fixedCosts", { name: t("plan.fixed.newName"), monthly: 0 }),
                )
              }
            >
              {t("plan.fixed.add")}
            </button>
          </Section>

          <Section title={t("plan.funding.title")} hint={t("plan.funding.hint")}>
            <ul className="space-y-2">
              {(plan.funding ?? []).map((fund, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id and keep their order
                <li key={index} className="space-y-1.5 rounded-lg bg-slate-50 p-2">
                  <div className="flex items-center gap-2">
                    <input
                      aria-label={t("plan.funding.name")}
                      value={fund.name}
                      onChange={(e) =>
                        edit((p) => updateListItem(p, "funding", index, { name: e.target.value }))
                      }
                      className={`${fieldClass} min-w-0 flex-1`}
                    />
                    <button
                      type="button"
                      onClick={() => edit((p) => removeListItem(p, "funding", index))}
                      className={removeButton}
                      aria-label={t("plan.remove")}
                    >
                      ✕
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="month"
                      aria-label={t("plan.funding.month", { name: fund.name })}
                      value={fund.month}
                      onChange={(e) => {
                        const month = e.target.value;
                        if (/^\d{4}-\d{2}$/.test(month))
                          edit((p) => updateListItem(p, "funding", index, { month }));
                      }}
                      className={`${fieldClass} w-40`}
                    />
                    <MoneyInput
                      label={t("plan.funding.amount", { name: fund.name })}
                      value={fund.amount}
                      onChange={(value) =>
                        edit((p) => updateListItem(p, "funding", index, { amount: value ?? 0 }))
                      }
                    />
                  </div>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className={smallButton}
              onClick={() =>
                edit((p) =>
                  addListItem(p, "funding", {
                    name: t("plan.funding.newName"),
                    amount: 0,
                    month: p.start,
                  }),
                )
              }
            >
              {t("plan.funding.add")}
            </button>
          </Section>
        </>
      )}
    </div>
  );
}
