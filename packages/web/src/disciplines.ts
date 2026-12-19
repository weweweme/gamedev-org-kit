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

/**
 * The discipline's color dark enough to read as small text on white (WCAG AA, 4.5:1). The color
 * itself stays for borders and fills, where it only has to be told apart.
 */
export function disciplineTextColor(discipline: Discipline | undefined): string {
  let [r, g, b] = hexRgb(disciplineColor(discipline));
  for (let i = 0; i < 20 && contrastOnWhite(r, g, b) < 4.5; i++) {
    r = Math.round(r * 0.9);
    g = Math.round(g * 0.9);
    b = Math.round(b * 0.9);
  }
  return `rgb(${r}, ${g}, ${b})`;
}

function hexRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function contrastOnWhite(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return 1.05 / (luminance + 0.05);
}

export const disciplineLabel = (discipline: Discipline | undefined) =>
  discipline ? i18n.t(`discipline.${discipline}`) : "";
