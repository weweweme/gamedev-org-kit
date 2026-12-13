import {
  addMonths,
  draftPlan,
  ORG_FOR_SIZE,
  PROCESS_FOR_SIZE,
  pickText,
  rolesForOrg,
  type TeamSize,
} from "@gamedev-org-kit/core";
import { useState } from "react";
import { AI_MODEL, AiError, draftWithAi, loadApiKey, saveApiKey } from "../../ai";
import { orgs, processes, rolesById } from "../../data";
import { uniqueDocId, useDocs } from "../../docStore";
import { useT } from "../../i18n";
import { clearPlanHistory, usePlans } from "../../planStore";
import { useProcessDocs } from "../../processDocStore";
import { Field, inputClass } from "../fields";
import { MoneyInput } from "./MoneyInput";
import { OrgSelect, ProcessSelect } from "./PlanInputs";

const SIZES: TeamSize[] = ["solo", "tiny", "indie", "mid", "large"];
/** Months until launch a team of each size often plans for; only a starting point. */
const DEV_MONTHS: Record<TeamSize, number> = { solo: 18, tiny: 12, indie: 18, mid: 24, large: 36 };

const thisMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
};

/** Answers a few questions and drafts a whole plan: chart, method, phase lengths, money. */
export function DraftForm({ onDone }: { onDone: () => void }) {
  const { t, lang } = useT();
  const put = usePlans((s) => s.put);
  const planIds = Object.keys(usePlans((s) => s.docs));
  const orgDocs = useDocs((s) => s.docs);
  const processDocs = useProcessDocs((s) => s.docs);
  const [size, setSize] = useState<TeamSize>("solo");
  const [orgId, setOrgId] = useState(ORG_FOR_SIZE.solo);
  const [processId, setProcessId] = useState(PROCESS_FOR_SIZE.solo);
  const [devMonths, setDevMonths] = useState(DEV_MONTHS.solo);
  const [liveMonths, setLiveMonths] = useState(0);
  const [start, setStart] = useState(addMonths(thisMonth(), 1));
  const [salary, setSalary] = useState<number>();
  const [budget, setBudget] = useState<number>();
  const [description, setDescription] = useState("");
  const [key, setKey] = useState(loadApiKey);
  const [keyDraft, setKeyDraft] = useState("");
  const [editingKey, setEditingKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const fillWithAi = async () => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const draft = await draftWithAi({
        key,
        description,
        orgs: [...Object.values(orgDocs), ...orgs],
        processes: [...Object.values(processDocs), ...processes],
        lang,
        today: thisMonth(),
      });
      const a = draft.answers;
      setSize(a.size);
      setOrgId(a.org ?? ORG_FOR_SIZE[a.size]);
      setProcessId(a.process ?? PROCESS_FOR_SIZE[a.size]);
      setDevMonths(a.devMonths);
      setLiveMonths(a.liveMonths);
      if (a.start) setStart(a.start);
      setSalary(a.salary);
      setBudget(a.budget);
      setNote(draft.note || t("plan.ai.filled"));
    } catch (e) {
      const kind = e instanceof AiError ? e.kind : "other";
      setError(t(`plan.ai.errors.${kind}`));
    } finally {
      setBusy(false);
    }
  };

  const pickSize = (next: TeamSize) => {
    setSize(next);
    setOrgId(ORG_FOR_SIZE[next]);
    setProcessId(PROCESS_FOR_SIZE[next]);
    setDevMonths(DEV_MONTHS[next]);
  };

  const create = () => {
    const org = orgDocs[orgId] ?? orgs.find((o) => o.id === orgId);
    const process = processDocs[processId] ?? processes.find((p) => p.id === processId);
    if (!org || !process) return;
    const name = `${pickText(org.name, lang)} · ${pickText(process.name, lang)}`;
    put(
      draftPlan(
        {
          size,
          devMonths,
          liveMonths,
          start,
          ...(salary ? { salary } : {}),
          ...(budget ? { budget } : {}),
        },
        {
          id: uniqueDocId("my-plan", planIds),
          name: { [lang]: name },
          fundingName: t("plan.draft.fundingName"),
          org,
          process,
          rolesById: rolesForOrg(org, rolesById),
        },
      ),
    );
    // Undo starts from the new plan; undoing past its creation would make it vanish.
    clearPlanHistory();
    onDone();
  };

  const number = (label: string, value: number, set: (n: number) => void, max: number) => (
    <Field label={label}>
      <input
        type="number"
        min={0}
        max={max}
        aria-label={label}
        value={value}
        onChange={(e) => set(Math.max(0, Math.min(max, Math.round(Number(e.target.value)) || 0)))}
        className={inputClass}
      />
    </Field>
  );

  return (
    <div className="space-y-4">
      <section
        aria-label={t("plan.ai.title")}
        className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-800">{t("plan.ai.title")}</h3>
          {key && !editingKey ? (
            <span className="text-xs text-slate-500">
              {t("plan.ai.keySaved")}{" "}
              <button
                type="button"
                onClick={() => {
                  saveApiKey("");
                  setKey("");
                }}
                className="underline hover:text-slate-800"
              >
                {t("plan.ai.forgetKey")}
              </button>
            </span>
          ) : null}
        </div>
        <textarea
          aria-label={t("plan.ai.description")}
          rows={2}
          value={description}
          placeholder={t("plan.ai.placeholder")}
          onChange={(e) => setDescription(e.target.value)}
          className={inputClass}
        />
        {!key || editingKey ? (
          <div className="space-y-1.5">
            <div className="flex gap-2">
              <input
                type="password"
                autoComplete="off"
                aria-label={t("plan.ai.key")}
                placeholder="sk-ant-…"
                value={keyDraft}
                onChange={(e) => setKeyDraft(e.target.value.trim())}
                className={`${inputClass} min-w-0 flex-1`}
              />
              <button
                type="button"
                disabled={!keyDraft}
                onClick={() => {
                  saveApiKey(keyDraft);
                  setKey(keyDraft);
                  setKeyDraft("");
                  setEditingKey(false);
                }}
                className="shrink-0 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                {t("plan.ai.saveKey")}
              </button>
            </div>
            <p className="text-xs text-slate-500">{t("plan.ai.keyHint", { model: AI_MODEL })}</p>
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!key || !description.trim() || busy}
            onClick={() => void fillWithAi()}
            className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
          >
            {busy ? t("plan.ai.busy") : t("plan.ai.fill")}
          </button>
          {!key ? <span className="text-xs text-slate-500">{t("plan.ai.needKey")}</span> : null}
        </div>
        {note ? (
          <p role="status" className="rounded-md bg-white px-2.5 py-2 text-xs text-slate-700">
            {note}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-xs text-red-600">
            {error}
          </p>
        ) : null}
      </section>
      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-slate-600">
          {t("plan.draft.size")}
        </legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SIZES.map((option) => (
            <label
              key={option}
              className={[
                "cursor-pointer rounded-lg border px-3 py-2 text-sm",
                size === option
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
              ].join(" ")}
            >
              <input
                type="radio"
                name="team-size"
                value={option}
                checked={size === option}
                onChange={() => pickSize(option)}
                className="sr-only"
              />
              {t(`plan.draft.sizes.${option}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={t("plan.basics.org")}>
        <OrgSelect label={t("plan.basics.org")} value={orgId} onChange={setOrgId} />
      </Field>
      <Field label={t("plan.draft.method")}>
        <ProcessSelect label={t("plan.draft.method")} value={processId} onChange={setProcessId} />
        <span className="mt-1 block text-xs text-slate-500">{t("plan.draft.methodHint")}</span>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        {number(t("plan.draft.devMonths"), devMonths, setDevMonths, 120)}
        {number(t("plan.draft.liveMonths"), liveMonths, setLiveMonths, 120)}
      </div>
      <Field label={t("plan.basics.start")}>
        <input
          type="month"
          aria-label={t("plan.basics.start")}
          value={start}
          onChange={(e) => e.target.value && setStart(e.target.value)}
          className={inputClass}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("plan.draft.salary")}>
          <MoneyInput
            label={t("plan.draft.salary")}
            value={salary}
            placeholder={t("plan.draft.optional")}
            onChange={setSalary}
          />
        </Field>
        <Field label={t("plan.draft.budget")}>
          <MoneyInput
            label={t("plan.draft.budget")}
            value={budget}
            placeholder={t("plan.draft.optional")}
            onChange={setBudget}
          />
        </Field>
      </div>
      <p className="text-xs text-slate-500">{t("plan.draft.after")}</p>
      <button
        type="button"
        onClick={create}
        className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
      >
        {t("plan.draft.create")}
      </button>
    </div>
  );
}
