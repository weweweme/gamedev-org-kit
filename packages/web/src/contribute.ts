import {
  type ContributionWarning,
  checkDataFiles,
  type DataIssue,
  pickText,
  prepareContribution,
} from "@gamedev-org-kit/core";
import type { Org, Process } from "@gamedev-org-kit/schema";
import { stringify } from "yaml";
import { create } from "zustand";
import { orgs, processes, roles, rolesById } from "./data";
import i18n from "./i18n";
import { useView } from "./store";

/**
 * "기여용 내보내기": turns a chart or process into repository files (data/orgs, data/roles,
 * data/processes), checks them the way CI will, and opens a dialog that hands them to GitHub:
 * a file opened in GitHub's editor with its content filled in (GitHub forks and opens the pull
 * request for whoever has no write access), the upload page for several files at once, or a zip.
 */

export const REPO = "weweweme/gamedev-org-kit";
const GUIDE_URL = `https://github.com/${REPO}/blob/main/CONTRIBUTING.md`;
// No anchors/aliases: data files should read plainly even when two fields share a value.
const yaml = (value: unknown) => stringify(value, { lineWidth: 0, aliasDuplicateObjects: false });

export async function downloadZip(files: Record<string, string>, zipName: string) {
  // Loaded on the first contribution export, not with the app.
  const { strToU8, zipSync } = await import("fflate");
  const zipped = zipSync(
    Object.fromEntries(Object.entries(files).map(([p, s]) => [p, strToU8(s)])),
  );
  const url = URL.createObjectURL(new Blob([zipped as BlobPart], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = zipName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const describeWarning = (warning: ContributionWarning): string => {
  switch (warning.kind) {
    case "peopleRemoved":
      return i18n.t("contribute.warn.peopleRemoved", { count: warning.count });
    case "roleRenamed":
      return i18n.t("contribute.warn.roleRenamed", { from: warning.from, to: warning.to });
    case "roleNeedsId":
      return i18n.t("contribute.warn.roleNeedsId", { id: warning.id });
    case "roleNeedsSummary":
      return i18n.t("contribute.warn.roleNeedsSummary", { id: warning.id });
    case "noSources":
      return i18n.t("contribute.warn.noSources");
  }
};

function guide(files: string[], warnings: string[]): string {
  const t = i18n.t.bind(i18n);
  return [
    `# ${t("contribute.guide.title")}`,
    "",
    t("contribute.guide.intro"),
    "",
    `## ${t("contribute.guide.files")}`,
    ...files.map((file) => `- \`${file}\``),
    "",
    ...(warnings.length
      ? [`## ${t("contribute.guide.check")}`, ...warnings.map((w) => `- ${w}`), ""]
      : []),
    `## ${t("contribute.guide.steps")}`,
    `1. ${t("contribute.guide.step1")}`,
    `2. ${t("contribute.guide.step2")}`,
    "   ```bash",
    "   pnpm format && pnpm test",
    "   ```",
    `3. ${t("contribute.guide.step3")}`,
    "",
    t("contribute.guide.more", { url: GUIDE_URL }),
    "",
  ].join("\n");
}

export interface Contribution {
  id: string;
  /** Repository path → file content. */
  files: Record<string, string>;
  /** Things to look at before opening the pull request. */
  warnings: string[];
  /** What CI's data check would say about these files. */
  issues: DataIssue[];
  /** Paths that already exist in the repository (bundled templates): edits, not new files. */
  existing: string[];
}

/** The contribution the dialog shows; undefined when it is closed. */
export const useContribution = create<{ current: Contribution | undefined }>(() => ({
  current: undefined,
}));

const bundled = new Set([
  ...roles.map((r) => `data/roles/${r.id}.yaml`),
  ...orgs.map((o) => `data/orgs/${o.id}.yaml`),
  ...processes.map((p) => `data/processes/${p.id}.yaml`),
]);

function finish(files: Record<string, string>, id: string, warnings: string[]) {
  const issues = checkDataFiles(
    Object.entries(files).map(([path, text]) => ({ path, text })),
    i18n.language === "en" ? "en" : "ko",
    { roles, orgs, processes },
  );
  useContribution.setState({
    current: {
      id,
      files,
      warnings,
      issues,
      existing: Object.keys(files).filter((p) => bundled.has(p)),
    },
  });
}

/** The zip, with a guide for those who work with git. */
export function downloadContribution({ id, files, warnings }: Contribution) {
  const paths = Object.keys(files);
  void downloadZip({ ...files, "CONTRIBUTE.md": guide(paths, warnings) }, `contribution-${id}.zip`);
  useView.getState().setNotice({
    kind: "success",
    title: i18n.t("contribute.done", { count: paths.length }),
  });
}

// GitHub's editor takes the content in its address; past this length the content is copied to
// the clipboard instead, to paste into the editor.
const URL_LIMIT = 7_000;

/** GitHub's page for this file: a new file with its content filled in, or the existing file. */
export function githubFileUrl(path: string, content: string, existing: boolean) {
  if (existing) return { url: `https://github.com/${REPO}/edit/main/${path}`, filled: false };
  const base = `https://github.com/${REPO}/new/main?filename=${encodeURIComponent(path)}`;
  const full = `${base}&value=${encodeURIComponent(content)}`;
  return full.length <= URL_LIMIT ? { url: full, filled: true } : { url: base, filled: false };
}

/** GitHub's upload page, for adding several files (the unzipped data folder) in one pull request. */
export const githubUploadUrl = () => `https://github.com/${REPO}/upload/main`;

export function exportOrgContribution(org: Org) {
  const { org: chart, roles, warnings } = prepareContribution(org, rolesById);
  const files: Record<string, string> = { [`data/orgs/${chart.id}.yaml`]: yaml(chart) };
  for (const role of roles) files[`data/roles/${role.id}.yaml`] = yaml(role);
  finish(files, chart.id, [i18n.t("contribute.warn.renameFile"), ...warnings.map(describeWarning)]);
}

export function exportProcessContribution(process: Process) {
  const warnings = [i18n.t("contribute.warn.renameFile")];
  if (!process.sources?.length) warnings.push(describeWarning({ kind: "noSources" }));
  finish({ [`data/processes/${process.id}.yaml`]: yaml(process) }, process.id, warnings);
}

/** Label for the contribution button's tooltip, naming the document. */
export const contributeTitle = (name: Org["name"], lang: string) =>
  i18n.t("contribute.title", { name: pickText(name, lang) });
