import type { Discipline } from "@gamedev-org-kit/schema";
import i18n from "./i18n";

/** Accent color per discipline (Tailwind palette values). Names come from the locale files. */
export const disciplines: Record<Discipline, { color: string }> = {
  leadership: { color: "#7c3aed" },
  design: { color: "#2563eb" },
  programming: { color: "#0891b2" },
  art: { color: "#db2777" },
  "tech-art": { color: "#ea580c" },
  audio: { color: "#ca8a04" },
  production: { color: "#16a34a" },
  qa: { color: "#65a30d" },
  "live-ops": { color: "#0d9488" },
  business: { color: "#9333ea" },
  corporate: { color: "#64748b" },
};

export const disciplineColor = (discipline: Discipline | undefined) =>
  discipline ? disciplines[discipline].color : "#94a3b8";

export const disciplineLabel = (discipline: Discipline | undefined) =>
  discipline ? i18n.t(`discipline.${discipline}`) : "";
