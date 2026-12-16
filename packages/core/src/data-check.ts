import {
  createSchemaValidator,
  type DocumentKind,
  type Org,
  type Process,
  type Role,
} from "@gamedev-org-kit/schema";
import { isMap, isSeq, LineCounter, type Node, parseDocument } from "yaml";
import { checkReferences, type DataSet } from "./references";

/**
 * Checks the repository's data/ files the way CI does, and says where each problem is: the file,
 * the line, and what is wrong, in words a contributor without the code can act on. The data test
 * runs it, and CI turns its issues into notes on the pull request's changed lines.
 */

export interface DataFile {
  /** Repository path, e.g. "data/roles/prop-modeler.yaml". */
  path: string;
  text: string;
}

export interface DataIssue {
  path: string;
  /** 1-based, when the problem has a place in the file. */
  line?: number | undefined;
  message: string;
}

const KIND_OF_FOLDER: Record<string, Exclude<DocumentKind, "plan">> = {
  roles: "role",
  orgs: "org",
  processes: "process",
};

/**
 * `library`: documents already in the repository that the files may refer to (the app passes its
 * bundled templates when checking a contribution). Files replace library documents of the same id.
 */
export function checkDataFiles(
  files: DataFile[],
  locale: "ko" | "en" = "ko",
  library: DataSet = { roles: [], orgs: [], processes: [] },
): DataIssue[] {
  const ko = locale === "ko";
  const validate = createSchemaValidator({ locale });
  const issues: DataIssue[] = [];
  const parsed: Record<Exclude<DocumentKind, "plan">, { path: string; data: unknown }[]> = {
    role: [],
    org: [],
    process: [],
  };
  // Where each document lives, for placing cross-file problems.
  const pathOf = new Map<string, { path: string; locate: (at: string[]) => number | undefined }>();

  for (const file of files) {
    const folder = /^data\/([^/]+)\/[^/]+\.yaml$/.exec(file.path)?.[1];
    const kind = folder ? KIND_OF_FOLDER[folder] : undefined;
    if (!kind) {
      issues.push({
        path: file.path,
        message: ko
          ? "data/roles, data/orgs, data/processes 중 한 곳에 .yaml 파일로 두세요."
          : "Put it in data/roles, data/orgs or data/processes as a .yaml file.",
      });
      continue;
    }
    const lines = new LineCounter();
    const doc = parseDocument(file.text, { lineCounter: lines, prettyErrors: false });
    if (doc.errors.length) {
      for (const error of doc.errors) {
        issues.push({
          path: file.path,
          line: lines.linePos(error.pos[0]).line,
          message: `${ko ? "YAML 문법 오류" : "YAML syntax error"}: ${error.message.split("\n")[0]}`,
        });
      }
      continue;
    }
    const data = doc.toJS() as { id?: unknown };
    const locate = (at: string[]) => {
      // The deepest node that exists along the path, so a missing field points at its parent.
      for (let n = at.length; n >= 0; n--) {
        const node = doc.getIn(at.slice(0, n), true) as Node | undefined;
        if (node && (n > 0 || isMap(node) || isSeq(node)) && node.range)
          return lines.linePos(node.range[0]).line;
      }
      return undefined;
    };

    for (const issue of validate(kind, data)) {
      const at = issue.path.split("/").filter(Boolean);
      issues.push({
        path: file.path,
        line: locate(at),
        message: `${issue.path}: ${issue.message}`,
      });
    }
    const name = file.path.split("/").pop();
    if (typeof data?.id === "string" && name !== `${data.id}.yaml`) {
      issues.push({
        path: file.path,
        line: locate(["id"]),
        message: ko
          ? `파일 이름은 id와 같아야 해요: ${data.id}.yaml`
          : `The file name must match the id: ${data.id}.yaml`,
      });
    }
    parsed[kind].push({ path: file.path, data });
    if (typeof data?.id === "string") pathOf.set(`${kind}:${data.id}`, { path: file.path, locate });
  }

  const withLibrary = <T extends { id: string }>(own: T[], lib: T[]) => {
    const ids = new Set(own.map((doc) => doc.id));
    return [...lib.filter((doc) => !ids.has(doc.id)), ...own];
  };
  for (const issue of checkReferences({
    roles: withLibrary(
      parsed.role.map((f) => f.data as Role),
      library.roles,
    ),
    orgs: withLibrary(
      parsed.org.map((f) => f.data as Org),
      library.orgs,
    ),
    processes: withLibrary(
      parsed.process.map((f) => f.data as Process),
      library.processes,
    ),
  })) {
    // "org:standard/nodes/ad" → the org file; the node id is searched for in it.
    const [kind, rest = ""] = issue.at.split(":");
    const [id = "", ...inside] = rest.split("/");
    const where = pathOf.get(`${kind}:${id}`);
    // Problems that are only in the library are not the contribution's to fix.
    if (!where && (library.roles.length || library.orgs.length || library.processes.length))
      continue;
    issues.push({
      path: where?.path ?? `data/${kind}`,
      line: where?.locate(inside.length ? [] : ["id"]),
      message: `${ko ? "참조 오류" : "Reference"} (${issue.at}): ${issue.message}`,
    });
  }
  return issues;
}

/** One line per issue, the way GitHub Actions turns output into notes on a pull request. */
export function dataIssueAnnotations(issues: DataIssue[]): string {
  const encode = (text: string) =>
    text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  return issues
    .map(
      (issue) =>
        `::error file=${issue.path}${issue.line ? `,line=${issue.line}` : ""}::${encode(issue.message)}`,
    )
    .join("\n");
}
