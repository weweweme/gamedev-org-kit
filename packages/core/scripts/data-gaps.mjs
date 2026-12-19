// Lists what the bundled data/ still lacks, as Markdown: roles without responsibilities, links
// or other names, text with only one language, templates without sources. Nothing here fails
// a build; it shows contributors where help is most useful. Runs in CI's job summary.
// Usage: node packages/core/scripts/data-gaps.mjs
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const root = new URL("../../../data/", import.meta.url).pathname;
const load = (folder) =>
  readdirSync(join(root, folder))
    .filter((name) => name.endsWith(".yaml"))
    .map((name) => ({
      path: `data/${folder}/${name}`,
      doc: parse(readFileSync(join(root, folder, name), "utf8")),
    }));

const files = [...load("roles"), ...load("orgs"), ...load("processes")];
const roles = files.filter((f) => f.path.startsWith("data/roles/") && !f.doc.isGroup);
const linked = new Set(roles.flatMap((f) => (f.doc.collaborates ?? []).map((c) => c.role)));

// Localized text ({ ko, en }) with one of the two missing, anywhere in a document.
function oneLanguage(value, at = "") {
  if (Array.isArray(value)) return value.flatMap((v, i) => oneLanguage(v, `${at}/${i}`));
  if (!value || typeof value !== "object") return [];
  const keys = Object.keys(value);
  if (keys.length && keys.every((k) => k === "ko" || k === "en"))
    return value.ko && value.en ? [] : [at || "/"];
  return keys.flatMap((k) => oneLanguage(value[k], `${at}/${k}`));
}

const gaps = [
  {
    title: "담당 업무(responsibilities)가 없는 역할",
    items: roles.filter((f) => !f.doc.responsibilities?.length).map((f) => f.doc.id),
  },
  {
    title: "협업 관계가 없는 역할 (주고받는 쪽 모두)",
    items: roles
      .filter((f) => !f.doc.collaborates?.length && !linked.has(f.doc.id))
      .map((f) => f.doc.id),
  },
  {
    title: "다른 이름(aliases)이 없는 역할",
    items: roles.filter((f) => !f.doc.aliases?.length).map((f) => f.doc.id),
  },
  {
    title: "한 언어로만 쓴 문구",
    items: files.flatMap((f) => oneLanguage(f.doc).map((at) => `${f.path} ${at}`)),
  },
  {
    title: "출처(sources)가 없는 파일",
    items: files.filter((f) => !f.doc.sources?.length).map((f) => f.path),
  },
];

console.log("## 데이터 빈 곳\n");
console.log("기여가 가장 도움이 되는 곳이다. 빌드를 막지는 않는다.\n");
console.log("| 항목 | 개수 |\n|---|---|");
for (const gap of gaps) console.log(`| ${gap.title} | ${gap.items.length} |`);
for (const gap of gaps.filter((g) => g.items.length)) {
  console.log(`\n<details><summary>${gap.title} (${gap.items.length})</summary>\n`);
  for (const item of gap.items) console.log(`- \`${item}\``);
  console.log("\n</details>");
}
