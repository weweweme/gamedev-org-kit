import { useCloud } from "../cloud/cloudStore";
import { useT } from "../i18n";

/** Who else has this team open right now, and on which tab. */
export function Viewers() {
  const { t } = useT();
  const viewers = useCloud((state) => state.viewers);
  if (!viewers.length) return null;
  const shown = viewers.slice(0, 3);
  return (
    <ul aria-label={t("presence.label")} className="hidden items-center gap-1 sm:flex">
      {shown.map((viewer) => (
        <li
          key={viewer.id}
          title={t("presence.on", { name: viewer.name, tab: t(`app.tabs.${viewer.tab}`) })}
          className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800"
        >
          <span aria-hidden className="size-1.5 rounded-full bg-emerald-500" />
          {viewer.name}
          <span className="text-emerald-600">{` · ${t(`app.tabs.${viewer.tab}`)}`}</span>
        </li>
      ))}
      {viewers.length > shown.length ? (
        <li className="text-xs text-slate-500">+{viewers.length - shown.length}</li>
      ) : null}
    </ul>
  );
}
