// Gzip budget per chunk (rules/code.md, docs/08 §8): runs after `vite build` and fails the build
// when a JavaScript or CSS chunk in dist/assets/ grows past its budget. Raise a budget only to the
// measured size + 5 KiB, rounded up, with a dated comment saying why.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { DIST_DIR } from "./paths.mjs";

const KIB = 1024;
// Chunk name prefix -> gzip budget in KiB; DEFAULT for any chunk not named here.
const BUDGETS = { DEFAULT: 150 };

const dir = path.join(DIST_DIR, "assets");
const chunks = readdirSync(dir).filter((f) => /\.(js|css)$/.test(f));
if (!chunks.length) {
  console.error(`gzip budget: no .js or .css chunk in ${dir}; run vite build first`);
  process.exit(1);
}
const budgetOf = (file) => BUDGETS[Object.keys(BUDGETS).find((k) => k !== "DEFAULT" && file.startsWith(k))] ?? BUDGETS.DEFAULT;
const over = chunks.flatMap((file) => {
  const kib = gzipSync(readFileSync(path.join(dir, file))).length / KIB;
  console.log(`${file}: ${kib.toFixed(1)} KiB gzip (budget ${budgetOf(file)})`);
  return kib > budgetOf(file) ? [`${file} is ${kib.toFixed(1)} KiB gzip, over its ${budgetOf(file)} KiB budget`] : [];
});
if (over.length) {
  console.error(`gzip budget:\n- ${over.join("\n- ")}`);
  process.exit(1);
}
