// Summarizes data/ changes in a pull request as Markdown, for the CI job summary.
// Usage: node packages/core/scripts/data-summary.mjs <base-ref>   (e.g. origin/main)
// Prints nothing when data/ did not change. Validation itself runs in `pnpm test`.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parse } from "yaml";

const base = process.argv[2] ?? "origin/main";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" });

const changes = git("diff", "--name-status", "--no-renames", `${base}...HEAD`, "--", "data/")
  .split("\n")
  .filter(Boolean)
  .map((line) => {
    const [status, path] = line.split("\t");
    return { status, path };
  })
  .filter(({ path }) => path?.endsWith(".yaml"));

if (changes.length === 0) process.exit(0);

const STATUS = { A: "추가", M: "수정", D: "삭제" };
const KIND = { roles: "역할", orgs: "조직도", processes: "프로세스" };
const text = (value) => value?.ko ?? value?.en ?? Object.values(value ?? {})[0] ?? "";
const cell = (value) =>
  String(value ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\n/g, " ");

function load({ status, path }) {
  const source = status === "D" ? git("show", `${base}:${path}`) : readFileSync(path, "utf8");
  return parse(source) ?? {};
}

function walk(nodes, visit) {
  for (const node of nodes ?? []) {
    visit(node);
    walk(node.children, visit);
  }
}

function describe(kind, doc) {
  if (kind === "roles") {
    return [doc.discipline, doc.isGroup ? "팀" : null, doc.memberOf ? `소속 ${doc.memberOf}` : null]
      .filter(Boolean)
      .join(" · ");
  }
  if (kind === "orgs") {
    let nodes = 0;
    let headcount = 0;
    let people = 0;
    walk(doc.nodes, (node) => {
      nodes += 1;
      headcount += node.headcount ?? 0;
      people += node.people?.length ?? 0;
    });
    const parts = [`노드 ${nodes}개`, headcount ? `인원 ${headcount}명` : null];
    if (doc.genre) parts.push(`장르 ${text(doc.genre)}`);
    if (doc.scale) parts.push(`규모 ${doc.scale}`);
    if (people) parts.push(`⚠️ 사람 이름 ${people}개`);
    return parts.filter(Boolean).join(" · ");
  }
  if (kind === "processes") {
    return `${doc.style} · 단계 ${doc.phases?.length ?? 0}개`;
  }
  return "";
}

const rows = changes.map((change) => {
  const kind = change.path.split("/")[1];
  const doc = load(change);
  const checks = [];
  if (change.status === "D") checks.push("⚠️ 공개된 id 삭제");
  if (change.status !== "D" && !doc.sources?.length) checks.push("출처 없음");
  if (change.status !== "D" && kind === "roles" && !doc.summary?.en) checks.push("영어 요약 없음");
  return [
    STATUS[change.status] ?? change.status,
    KIND[kind] ?? kind,
    `\`${change.path}\``,
    text(doc.name),
    describe(kind, doc),
    checks.join(", "),
  ];
});

const tally = new Map();
for (const [status] of rows) tally.set(status, (tally.get(status) ?? 0) + 1);
const counts = [...tally].map(([status, count]) => `${status} ${count}`).join(", ");

console.log("## 데이터 변경 요약\n");
console.log(
  `바뀐 데이터 파일 ${rows.length}개 (${counts}). 스키마·참조 검사는 \`pnpm test\`에서 통과했다.\n`,
);
console.log("| 상태 | 종류 | 파일 | 이름 | 내용 | 확인할 것 |");
console.log("| --- | --- | --- | --- | --- | --- |");
for (const row of rows) console.log(`| ${row.map(cell).join(" | ")} |`);

if (changes.some((change) => change.status === "D")) {
  console.log(
    "\n⚠️ 지운 파일이 있다. 공개된 `id`는 사용자가 저장한 조직도와 다른 파일이 참조하므로, " +
      "이름을 바꾸거나 합친 경우라도 지우기 전에 관리자와 상의한다.",
  );
}
