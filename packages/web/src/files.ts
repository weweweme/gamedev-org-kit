import type { ReferenceIssue } from "@gamedev-org-kit/core";
import {
  checkOrg,
  decodeShare,
  encodeShare,
  parseOrgYaml,
  pickText,
  SHARE_PARAM,
  serializeOrg,
  shareTokenFromHash,
  stripPeople,
} from "@gamedev-org-kit/core";
import type { Org, SchemaIssue } from "@gamedev-org-kit/schema";
import { fileOpen, fileSave } from "browser-fs-access";
import { create } from "zustand";
import { orgs, roles } from "./data";
import { clearHistory, uniqueDocId, useDocs } from "./docStore";
import i18n from "./i18n";
import { useView } from "./store";

/**
 * Saving and opening org charts as YAML files (ADR 0001: files are the source of truth).
 * Chrome/Edge write back to the same file through the File System Access API;
 * other browsers download a file and open through an upload dialog (browser-fs-access).
 */

export const fileOptions = {
  extensions: [".yaml", ".yml"],
  mimeTypes: ["text/yaml", "application/x-yaml", "text/plain"],
  get description() {
    return i18n.t("files.description");
  },
};

/** File handles by doc id, for "저장" to overwrite the same file. In-memory only. */
const handles = new Map<string, FileSystemFileHandle>();

/** The last version of each doc written to or read from a file, to show unsaved changes. */
interface SavedState {
  saved: Record<string, Org>;
  markSaved: (org: Org) => void;
}
export const useSaved = create<SavedState>((set) => ({
  saved: {},
  markSaved: (org) => set(({ saved }) => ({ saved: { ...saved, [org.id]: org } })),
}));

export const useHasUnsavedChanges = (orgId: string) =>
  useSaved((s) => s.saved[orgId]) !== useDocs((s) => s.docs[orgId]);

/** Localized wording for the reference checks that can come up in a single org chart file. */
const referenceMessages: [RegExp, string][] = [
  [/^role "(.+)" does not exist$/, "files.ref.roleMissing"],
  [/^duplicate node id "(.+)"$/, "files.ref.duplicateNode"],
  [/^alsoCovers role "(.+)" does not exist$/, "files.ref.hatMissing"],
  [/^alsoCovers repeats the node's own role "(.+)"$/, "files.ref.hatOwnRole"],
  [/^node "(.+)" does not exist$/, "files.ref.variantNodeMissing"],
  [/^parent "(.+)" does not exist$/, "files.ref.variantParentMissing"],
  [/^node "(.+)" cannot be its own parent$/, "files.ref.ownParent"],
  [/^duplicate phase id "(.+)"$/, "files.ref.duplicatePhase"],
  [/^gate\.decidedBy "(.+)" does not exist$/, "files.ref.deciderMissing"],
  [/^custom role id "(.+)" clashes with a library role$/, "files.ref.customClash"],
  [/^duplicate custom role id "(.+)"$/, "files.ref.customDuplicate"],
  [/^memberOf "(.+)" does not exist$/, "files.ref.memberMissing"],
  [/^memberOf "(.+)" is not a team \(isGroup\)$/, "files.ref.memberNotTeam"],
  [/^memberOf forms a cycle via "(.+)"$/, "files.ref.memberCycle"],
];

export const uiLocale = () => (i18n.language === "en" ? "en" : "ko");

const translateReference = (message: string) => {
  for (const [pattern, key] of referenceMessages) {
    const match = pattern.exec(message);
    if (match?.[1] !== undefined) return i18n.t(key, { id: match[1] });
  }
  return message;
};

export const describeIssues = (schemaIssues: SchemaIssue[], referenceIssues: ReferenceIssue[]) => [
  ...schemaIssues.map((issue) => `${issue.path}: ${issue.message}`),
  ...referenceIssues.map((issue) => `${issue.at}: ${translateReference(issue.message)}`),
];

export const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

/**
 * Validates and saves an org chart. "저장" reuses the file handle when the browser has one;
 * "다른 이름으로 저장" (saveAs) always asks for a location. Templates are exported the same way.
 */
export async function saveOrg(org: Org, { saveAs = false } = {}): Promise<void> {
  const { setNotice } = useView.getState();
  const { schemaIssues, referenceIssues } = checkOrg(org, roles, uiLocale());
  const problems = describeIssues(schemaIssues, referenceIssues);
  if (problems.length > 0) {
    setNotice({
      kind: "warning",
      title: i18n.t("files.precheck", { count: problems.length }),
      details: problems,
    });
    if (!window.confirm(i18n.t("files.confirmSaveWithProblems", { count: problems.length })))
      return;
  }

  const blob = new Blob([serializeOrg(org)], { type: "text/yaml" });
  try {
    const existing = saveAs ? null : (handles.get(org.id) ?? null);
    const handle = await fileSave(blob, { ...fileOptions, fileName: `${org.id}.yaml` }, existing);
    if (handle) handles.set(org.id, handle);
    useSaved.getState().markSaved(org);
    setNotice({
      kind: "success",
      title: handle
        ? i18n.t("files.savedTo", { name: handle.name })
        : i18n.t("files.downloaded", { name: `${org.id}.yaml` }),
    });
  } catch (e) {
    if (isAbort(e)) return;
    setNotice({
      kind: "error",
      title: i18n.t("files.saveFailed"),
      details: [e instanceof Error ? e.message : String(e)],
    });
  }
}

/**
 * Opens a YAML file as a user chart. Files that fail the schema are not loaded;
 * unknown role references load with a warning. An id that is already taken loads as a copy
 * unless the user chooses to replace their own chart with the same id.
 */
export async function openOrgFile(): Promise<void> {
  const { setNotice, setOrg, setMode } = useView.getState();
  let file: Awaited<ReturnType<typeof fileOpen>>;
  try {
    file = await fileOpen(fileOptions);
  } catch (e) {
    if (!isAbort(e)) {
      setNotice({ kind: "error", title: i18n.t("files.openFailed"), details: [String(e)] });
    }
    return;
  }

  const result = parseOrgYaml(await file.text(), roles, uiLocale());
  if (!result.ok) {
    setNotice({
      kind: "error",
      title: i18n.t("files.notOrgFile", { name: file.name }),
      details: result.error ? [result.error] : describeIssues(result.schemaIssues, []),
    });
    return;
  }

  let org = result.org;
  const { docs, put } = useDocs.getState();
  const isTemplateId = orgs.some((o) => o.id === org.id);
  const existing = docs[org.id];
  const replace =
    existing !== undefined &&
    window.confirm(
      i18n.t("files.confirmReplace", {
        name: pickText(existing.name, uiLocale()) || existing.id,
        id: org.id,
      }),
    );
  if (isTemplateId || (existing && !replace)) {
    const id = uniqueDocId(org.id, [...orgs.map((o) => o.id), ...Object.keys(docs)]);
    org = { ...org, id };
  } else if (file.handle) {
    handles.set(org.id, file.handle);
  }

  put(org);
  clearHistory();
  useSaved.getState().markSaved(org);
  setOrg(org.id);
  setMode("view");

  if (result.referenceIssues.length > 0) {
    setNotice({
      kind: "warning",
      title: i18n.t("files.openedWithUnknownRoles", { name: file.name }),
      details: describeIssues([], result.referenceIssues),
    });
  } else {
    setNotice({ kind: "success", title: i18n.t("files.opened", { name: file.name }) });
  }
}

/** A link that carries the whole chart in its fragment. People are left out unless asked. */
export async function createShareUrl(org: Org, { includePeople = false } = {}): Promise<string> {
  const token = await encodeShare(includePeople ? org : stripPeople(org));
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#${SHARE_PARAM}=${token}`;
}

/**
 * Opens a chart from a share link in the address bar (#share=...) as one of the user's charts,
 * then removes the fragment. A link to a chart the user already has, unchanged, just selects it;
 * any other id clash loads as a copy. Call after drafts have loaded.
 */
export async function importSharedFromLocation(): Promise<void> {
  const token = shareTokenFromHash(window.location.hash);
  if (!token) return;
  window.history.replaceState(null, "", window.location.pathname + window.location.search);

  const { setNotice, setOrg, setMode, setTab } = useView.getState();
  let data: unknown;
  try {
    data = await decodeShare(token);
  } catch {
    // Decompression errors are low-level ("Failed to fetch"); the title says enough.
    setNotice({ kind: "error", title: i18n.t("share.broken") });
    return;
  }
  const { schemaIssues, referenceIssues } = checkOrg(data, roles, uiLocale());
  if (schemaIssues.length > 0) {
    setNotice({
      kind: "error",
      title: i18n.t("share.broken"),
      details: describeIssues(schemaIssues, []),
    });
    return;
  }

  let org = data as Org;
  const { docs, put } = useDocs.getState();
  const existing = docs[org.id];
  const same = existing !== undefined && JSON.stringify(existing) === JSON.stringify(org);
  if (!same) {
    if (existing || orgs.some((o) => o.id === org.id)) {
      org = { ...org, id: uniqueDocId(org.id, [...orgs.map((o) => o.id), ...Object.keys(docs)]) };
    }
    put(org);
    clearHistory();
  }
  setTab("org");
  setOrg(org.id);
  setMode("view");

  const name = pickText(org.name, uiLocale()) || org.id;
  if (referenceIssues.length > 0) {
    setNotice({
      kind: "warning",
      title: i18n.t("share.importedWithUnknownRoles", { name }),
      details: describeIssues([], referenceIssues),
    });
  } else {
    setNotice({
      kind: "success",
      title: same ? i18n.t("share.alreadyHave", { name }) : i18n.t("share.imported", { name }),
    });
  }
}
