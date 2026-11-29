import type { ReferenceIssue } from "@gamedev-org-kit/core";
import { checkOrg, parseOrgYaml, serializeOrg } from "@gamedev-org-kit/core";
import type { Org, SchemaIssue } from "@gamedev-org-kit/schema";
import { fileOpen, fileSave } from "browser-fs-access";
import { create } from "zustand";
import { orgs, roles } from "./data";
import { uniqueDocId, useDocs } from "./docStore";
import { useView } from "./store";

/**
 * Saving and opening org charts as YAML files (ADR 0001: files are the source of truth).
 * Chrome/Edge write back to the same file through the File System Access API;
 * other browsers download a file and open through an upload dialog (browser-fs-access).
 */

const fileOptions = {
  extensions: [".yaml", ".yml"],
  mimeTypes: ["text/yaml", "application/x-yaml", "text/plain"],
  description: "조직도 YAML",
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

/** Korean wording for the reference checks that can come up in a single org chart file. */
const referenceMessagesKo: [RegExp, (id: string) => string][] = [
  [/^role "(.+)" does not exist$/, (id) => `역할 "${id}"이(가) 역할 라이브러리에 없어요`],
  [/^duplicate node id "(.+)"$/, (id) => `노드 id "${id}"가 두 번 이상 쓰였어요`],
  [/^node "(.+)" does not exist$/, (id) => `변형이 가리키는 노드 "${id}"가 없어요`],
  [/^parent "(.+)" does not exist$/, (id) => `변형이 가리키는 상위 노드 "${id}"가 없어요`],
  [
    /^node "(.+)" cannot be its own parent$/,
    (id) => `노드 "${id}"를 자기 자신의 하위로 둘 수 없어요`,
  ],
];

const translateReference = (message: string) => {
  for (const [pattern, toKo] of referenceMessagesKo) {
    const match = pattern.exec(message);
    if (match?.[1] !== undefined) return toKo(match[1]);
  }
  return message;
};

const describeIssues = (schemaIssues: SchemaIssue[], referenceIssues: ReferenceIssue[]) => [
  ...schemaIssues.map((issue) => `${issue.path}: ${issue.message}`),
  ...referenceIssues.map((issue) => `${issue.at}: ${translateReference(issue.message)}`),
];

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

/**
 * Validates and saves an org chart. "저장" reuses the file handle when the browser has one;
 * "다른 이름으로 저장" (saveAs) always asks for a location. Templates are exported the same way.
 */
export async function saveOrg(org: Org, { saveAs = false } = {}): Promise<void> {
  const { setNotice } = useView.getState();
  const { schemaIssues, referenceIssues } = checkOrg(org, roles, "ko");
  const problems = describeIssues(schemaIssues, referenceIssues);
  if (problems.length > 0) {
    setNotice({
      kind: "warning",
      title: `저장 전 검사에서 문제 ${problems.length}개를 찾았어요`,
      details: problems,
    });
    if (!window.confirm(`문제 ${problems.length}개가 있어요. 그래도 저장할까요?`)) return;
  }

  const blob = new Blob([serializeOrg(org)], { type: "text/yaml" });
  try {
    const existing = saveAs ? null : (handles.get(org.id) ?? null);
    const handle = await fileSave(blob, { ...fileOptions, fileName: `${org.id}.yaml` }, existing);
    if (handle) handles.set(org.id, handle);
    useSaved.getState().markSaved(org);
    setNotice({
      kind: "success",
      title: handle ? `${handle.name}에 저장했어요` : `${org.id}.yaml 파일을 내려받았어요`,
    });
  } catch (e) {
    if (isAbort(e)) return;
    setNotice({
      kind: "error",
      title: "저장하지 못했어요",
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
      setNotice({ kind: "error", title: "파일을 열지 못했어요", details: [String(e)] });
    }
    return;
  }

  const result = parseOrgYaml(await file.text(), roles, "ko");
  if (!result.ok) {
    setNotice({
      kind: "error",
      title: `${file.name}은(는) 조직도 파일 형식이 아니에요`,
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
      `"${existing.name.ko ?? existing.id}"와 같은 id(${org.id})의 조직도가 이미 있어요.\n확인: 덮어쓰기 / 취소: 사본으로 열기`,
    );
  if (isTemplateId || (existing && !replace)) {
    const id = uniqueDocId(org.id, [...orgs.map((o) => o.id), ...Object.keys(docs)]);
    org = { ...org, id };
  } else if (file.handle) {
    handles.set(org.id, file.handle);
  }

  put(org);
  useSaved.getState().markSaved(org);
  setOrg(org.id);
  setMode("view");

  if (result.referenceIssues.length > 0) {
    setNotice({
      kind: "warning",
      title: `${file.name}을(를) 열었지만 라이브러리에 없는 역할이 있어요`,
      details: describeIssues([], result.referenceIssues),
    });
  } else {
    setNotice({ kind: "success", title: `${file.name}을(를) 열었어요` });
  }
}
