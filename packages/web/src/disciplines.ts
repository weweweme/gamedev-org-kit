import type { Discipline } from "@gamedev-org-kit/schema";

/** Display name and accent color per discipline. Colors are Tailwind palette values. */
export const disciplines: Record<Discipline, { label: string; color: string }> = {
  leadership: { label: "총괄", color: "#7c3aed" },
  design: { label: "기획", color: "#2563eb" },
  programming: { label: "프로그래밍", color: "#0891b2" },
  art: { label: "아트", color: "#db2777" },
  "tech-art": { label: "테크니컬 아트", color: "#ea580c" },
  audio: { label: "사운드", color: "#ca8a04" },
  production: { label: "프로젝트 관리", color: "#16a34a" },
  qa: { label: "QA", color: "#65a30d" },
  "live-ops": { label: "운영", color: "#0d9488" },
  business: { label: "사업", color: "#9333ea" },
  corporate: { label: "경영지원", color: "#64748b" },
};

export const disciplineColor = (discipline: Discipline | undefined) =>
  discipline ? disciplines[discipline].color : "#94a3b8";

export const disciplineLabel = (discipline: Discipline | undefined) =>
  discipline ? disciplines[discipline].label : "";
