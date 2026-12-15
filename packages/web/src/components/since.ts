import type { TFunction } from "i18next";

/** "방금", "3분 전", or a date for older times. */
export function since(ms: number, t: TFunction): string {
  const minutes = Math.floor((Date.now() - ms) / 60_000);
  if (minutes < 1) return t("sync.justNow");
  if (minutes < 60) return t("sync.minutesAgo", { count: minutes });
  return new Date(ms).toLocaleString();
}
