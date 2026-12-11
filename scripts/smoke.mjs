// Smoke check of the install package (package/, from `npm run build`), end to end without a
// browser: start its bundled server.mjs in demo mode on its own test port, from the package folder
// as an install runs it, then check the page, the API and the guard. Stops the server it started.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { DIST_DIR, INDEX_FILE, PACKAGE_DIR } from "./paths.mjs";

const PORT = 5239; // test port: never the dev (5231) or live (5230) instance
const BASE = `http://127.0.0.1:${PORT}`;

function fail(msg) {
  console.error(`smoke: ${msg}`);
  process.exitCode = 1;
}

async function waitForServer(child, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error(`server exited with ${child.exitCode}`);
    try {
      const r = await fetch(`${BASE}/api/status`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("server did not start");
}

async function pageChecks() {
  const html = await (await fetch(`${BASE}/`)).text();
  if (!/<title>M365 Governance<\/title>/.test(html)) fail("page title is not the app's");
  const script = /<script[^>]+src="([^"]+\.js)"/.exec(html)?.[1];
  if (!script || (await fetch(BASE + script)).status !== 200) fail("script bundle not served");
}

/** The findings view grouped per site, with tags on its rows. */
async function groupChecks(id) {
  const groups = await (await fetch(`${BASE}/api/runs/${id}/groups?view=findings&limit=10`)).json();
  const tags = Object(groups.groups[0]).tags;
  if (!(groups.total > 0 && Array.isArray(tags) && tags.length > 0)) fail("findings were not grouped per site");
}

async function checks() {
  await pageChecks();
  const status = await (await fetch(`${BASE}/api/status`)).json();
  if (status.demo !== true) fail("server is not in demo mode");
  const list = await (await fetch(`${BASE}/api/runs`)).json();
  const id = list.items[0].id;
  const run = await (await fetch(`${BASE}/api/runs/${id}`)).json();
  const sites = Number(Object(run.coverage.sharepoint).total);
  if (!(sites > 0)) fail("demo run has no sites");
  const page = await (await fetch(`${BASE}/api/runs/${id}/rows?view=findings&limit=10`)).json();
  if (!(page.total > 0 && page.rows.length > 0)) fail("demo run has no findings");
  await groupChecks(id);
  const csv = await fetch(`${BASE}/api/runs/${id}/export?view=sharepoint%2Fsites`);
  if (!(csv.headers.get("content-type") ?? "").includes("text/csv")) fail("CSV export did not answer");
  if ((await fetch(`${BASE}/api/collect`, { method: "POST" })).status !== 403) fail("POST without the app header was not refused");
  const first = page.rows[0];
  const item = await fetch(`${BASE}/api/runs/${id}/items/${first.module}/${encodeURIComponent(first.itemId)}`);
  if (item.status !== 200) fail("item detail did not answer");
  if ((await fetch(`${BASE}/..%2Fpackage.json`)).status !== 404) fail("a path outside dist/ was served");
  return sites;
}

const INDEX = path.join(PACKAGE_DIR, DIST_DIR, INDEX_FILE);

if (!existsSync(path.join(PACKAGE_DIR, "server.mjs")) || !existsSync(INDEX)) {
  fail(`${PACKAGE_DIR}/ missing — run \`npm run build\` first`);
} else if (!/<script[^>]+src="[^"]+\.js"/.test(readFileSync(INDEX, "utf8"))) {
  fail(`no script bundle referenced in ${INDEX}`);
} else {
  const child = spawn(process.execPath, ["server.mjs", "--demo"], {
    cwd: PACKAGE_DIR,
    env: { ...process.env, M365GOV_PORT: String(PORT) },
    stdio: ["ignore", "ignore", "pipe"],
  });
  child.on("error", (err) => fail(`could not start the server: ${err.message}`));
  let log = "";
  child.stderr.on("data", (d) => (log += d));
  try {
    await waitForServer(child);
    const sites = await checks();
    if (!process.exitCode) console.log(`smoke: ok (demo server, ${sites} sites)`);
  } catch (err) {
    fail(`${err.message}\n${log}`);
  } finally {
    child.kill();
  }
}
