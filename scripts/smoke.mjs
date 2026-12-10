// Smoke check of the built app, end to end without a browser: start the server in demo mode on
// its own test port, then check the page, the API and the guard. Stops the server it started.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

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

async function checks() {
  await pageChecks();
  const status = await (await fetch(`${BASE}/api/status`)).json();
  if (status.demo !== true) fail("server is not in demo mode");
  const list = await (await fetch(`${BASE}/api/snapshots`)).json();
  const snap = await (await fetch(`${BASE}/api/snapshots/${list.items[0].id}`)).json();
  if (!(snap.sites.length > 0)) fail("demo snapshot has no sites");
  if ((await fetch(`${BASE}/api/collect`, { method: "POST" })).status !== 403) fail("POST without the app header was not refused");
  if ((await fetch(`${BASE}/..%2Fpackage.json`)).status !== 404) fail("a path outside dist/ was served");
  return snap.sites.length;
}

if (!existsSync("dist/index.html")) {
  fail("dist/index.html missing — run `npm run build` first");
} else if (!/<script[^>]+src="[^"]+\.js"/.test(readFileSync("dist/index.html", "utf8"))) {
  fail("no script bundle referenced in dist/index.html");
} else {
  const child = spawn(process.execPath, ["--import", "tsx", "server/index.ts", "--demo"], {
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
