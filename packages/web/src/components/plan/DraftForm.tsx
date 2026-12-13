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
import { orgs, processes, rolesById } from "../../data";
import { uniqueDocId, useDocs } from "../../docStore";
import { useT } from "../../i18n";
import { usePlans } from "../../planStore";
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
