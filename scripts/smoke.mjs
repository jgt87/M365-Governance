// Smoke check of the built app: dist/ exists and index.html references a bundle.
import { existsSync, readFileSync } from "node:fs";

const index = "dist/index.html";
if (!existsSync(index)) {
  console.error("smoke: dist/index.html missing — run `npm run build` first");
  process.exit(1);
}
const html = readFileSync(index, "utf8");
if (!/<script[^>]+src="[^"]+\.js"/.test(html)) {
  console.error("smoke: no script bundle referenced in dist/index.html");
  process.exit(1);
}
console.log("smoke: ok");
