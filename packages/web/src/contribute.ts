import { type ContributionWarning, pickText, prepareContribution } from "@gamedev-org-kit/core";
import type { Org, Process } from "@gamedev-org-kit/schema";
import { stringify } from "yaml";
import { rolesById } from "./data";
import i18n from "./i18n";
import { useView } from "./store";

/**
 * "기여용 내보내기": a zip laid out like the repository (data/orgs, data/roles, data/processes)
 * plus a short guide, so a contributor can copy the files in and open a pull request.
 */

const GUIDE_URL = "https://github.com/weweweme/gamedev-org-kit/blob/main/CONTRIBUTING.md";
// No anchors/aliases: data files should read plainly even when two fields share a value.
const yaml = (value: unknown) => stringify(value, { lineWidth: 0, aliasDuplicateObjects: false });

async function download(files: Record<string, string>, zipName: string) {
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

function finish(files: Record<string, string>, id: string, warnings: string[]) {
  const paths = Object.keys(files);
  void download({ ...files, "CONTRIBUTE.md": guide(paths, warnings) }, `contribution-${id}.zip`);
  useView.getState().setNotice({
    kind: warnings.length ? "warning" : "success",
    title: i18n.t("contribute.done", { count: paths.length }),
    details: warnings,
  });
}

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
