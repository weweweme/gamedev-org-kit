import { useT } from "../i18n";
import { closeTour, goToStep, openExamplePlan, TOUR_STEPS, useTour } from "../tour";

/** The first-visit tour: a card in the corner that walks through the tabs behind it. */
export function Tour() {
  const { t } = useT();
  const { open, step } = useTour();
  if (!open) return null;
  const current = TOUR_STEPS[step]?.id ?? "welcome";
  const last = step === TOUR_STEPS.length - 1;
  const button =
    "whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1 text-sm hover:bg-slate-100";
  const primary =
    "whitespace-nowrap rounded-md bg-slate-900 px-3 py-1 text-sm font-medium text-white hover:bg-slate-700";
  return (
    <section
      aria-label={t("tour.label")}
      className="fixed inset-x-2 bottom-2 z-40 space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-xl sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[24rem]"
    >
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-500">
          {t("tour.progress", { step: step + 1, total: TOUR_STEPS.length })}
        </span>
        <button
          type="button"
          onClick={closeTour}
          className="ml-auto rounded-md px-2 py-0.5 text-xs text-slate-500 hover:bg-slate-100"
        >
          {t("tour.close")}
        </button>
      </div>
      <h2 className="text-base font-semibold text-slate-900">{t(`tour.steps.${current}.title`)}</h2>
      <p className="leading-relaxed text-slate-600">{t(`tour.steps.${current}.body`)}</p>
      {current === "welcome" || last ? (
        <p className="rounded-md bg-indigo-50 px-2.5 py-2 text-xs text-indigo-900">
          {t("tour.exampleHint")}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {step > 0 ? (
          <button type="button" onClick={() => goToStep(step - 1)} className={button}>
            {t("tour.back")}
          </button>
        ) : null}
        {current === "welcome" || last ? (
          <button type="button" onClick={openExamplePlan} className={button}>
            {t("tour.example")}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => (last ? closeTour() : goToStep(step + 1))}
          className={`${primary} ml-auto`}
        >
          {current === "welcome" ? t("tour.start") : last ? t("tour.done") : t("tour.next")}
        </button>
      </div>
    </section>
  );
}
