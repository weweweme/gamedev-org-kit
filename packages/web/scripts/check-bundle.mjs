// Fails the build when the JavaScript a first visit downloads grows past the budget.
// "First visit" is what dist/index.html loads: its module script and modulepreload links.
// Tabs, the chart layout engine, image export and the account server client load later.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const BUDGET_KB = 340; // gzip
const dist = new URL("../dist/", import.meta.url).pathname;
const html = readFileSync(join(dist, "index.html"), "utf8");
const files = [...html.matchAll(/(?:src|href)="[^"]*?(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
let total = 0;
for (const file of files) {
  const size = gzipSync(readFileSync(join(dist, file))).length;
  total += size;
  console.log(`${(size / 1024).toFixed(1).padStart(8)} KB  ${file}`);
}
const kb = total / 1024;
console.log(`${kb.toFixed(1).padStart(8)} KB  first visit (gzip), budget ${BUDGET_KB} KB`);
if (kb > BUDGET_KB) {
  console.error(
    `First-visit JavaScript is over budget by ${(kb - BUDGET_KB).toFixed(1)} KB. Load the new code ` +
      "when it is needed (import() or React.lazy), or raise BUDGET_KB in this file with a reason.",
  );
  process.exit(1);
}
