// WCAG A/AA scan of every screen with data: starts the server on the built app (dist/, from
// `npm run build`) in demo mode on its own test port, opens each navigation view, the item panel of
// each view, a group row opened, the Settings tabs and the Scan sites panel, and runs the axe scan of
// check-a11y.mjs on each, in light and dark, at 1440 and 390 px. Invented demo data only.
// design-check.json has no data (an empty "api"), so `npm run check:design` saw the app's first
// screen only: a panel's Close button was never scanned (operator, 2026-12-11).
//
// The status is answered signed in and not in demo (an invented .example account), so the controls a
// signed-in person sees (Sign out, Scan sites, Scan again) are scanned too; every other read goes to
// the demo server. Writes are refused by the browser stub (api-stubs.mjs).
//
//   npm run check:a11y        (builds first)
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VIEW_DEFS } from "../shared/registry.ts";
import { findAxe, run } from "../tools/design/check-a11y.mjs";
import { open, withBrowser } from "../tools/design/check-design-rules.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 9576;
const BASE = `http://127.0.0.1:${PORT}`;
const SIZES = [[1440, 900], [390, 844]];
const READY = "table, .kit-empty, .kit-notice";

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${BASE}/api/status`)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`the demo server did not answer on ${BASE}`);
}

/** The status a signed-in administrator sees, outside demo mode; modules from the demo server. */
async function signedInStatus() {
  const s = await (await fetch(`${BASE}/api/status`)).json();
  return { ...s, demo: false, user: "admin@contoso.example", job: { status: "idle", phase: "", done: 0, total: 0, startedAt: null, runId: null, error: null } };
}

function views() {
  const out = [];
  for (const [id, def] of Object.entries(VIEW_DEFS)) {
    const at = `/#${encodeURIComponent(id)}`;
    out.push({ name: id, path: at, ready: READY });
    out.push({ name: `${id}: item panel`, path: at, ready: READY, steps: [{ clickSelector: ".table-open" }, { wait: 400 }] });
    if (def.group) out.push({ name: `${id}: group opened`, path: at, ready: READY, steps: [{ clickSelector: ".group-table__chevron" }, { wait: 300 }] });
  }
  out.push({ name: "settings: appearance", path: "/", ready: READY, steps: [{ clickSelector: ".settings__button" }, { wait: 300 }] });
  out.push({ name: "settings: modules", path: "/", ready: READY, steps: [{ clickSelector: ".settings__button" }, { clickSelector: ".settings-window__tab:nth-child(2)" }, { wait: 300 }] });
  out.push({ name: "settings: app registration", path: "/", ready: READY, steps: [{ clickSelector: ".settings__button" }, { clickSelector: ".settings-window__tab:nth-child(3)" }, { wait: 300 }] });
  out.push({ name: "scan sites", path: "/", ready: READY, steps: [{ click: "Scan sites" }, { wait: 400 }] });
  return out;
}

// axe files a contrast it measured inside a modal <dialog> under "incomplete" (needs review), not
// under violations: the Scan sites panel's white-on-white title and Close (1:1) passed check-a11y.mjs
// (operator, 2026-12-11). So a measured ratio below the one axe expects (4.5, or 3 for large text;
// 3 when axe names none) fails here too.
const CONTRAST = `axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] }, resultTypes: ['incomplete'] })
  .then((r) => JSON.stringify(r.incomplete.flatMap((x) => x.nodes).flatMap((n) => {
    const d = (n.any[0] && n.any[0].data) || {};
    const ratio = Number(d.contrastRatio), need = Number(String(d.expectedContrastRatio || '3').replace(':1', ''));
    return ratio > 0 && ratio < need ? [n.target.join(' ') + ': ' + ratio + ':1, needs ' + need + ':1'] : [];
  })))`;

/** The colour schemes each view is scanned in: the line's name for it, and dark or not. */
const SCHEMES = { "light scheme": false, "dark scheme": true };

/** The measured contrasts below the minimum that axe left as "needs review", per view and scheme. */
async function lowContrast(page, cfg, axe) {
  const out = [];
  for (const view of cfg.views) for (const [scheme, dark] of Object.entries(SCHEMES)) {
    await open(page, cfg, view, cfg.size, false, { reduced: true, dark });
    await page.js(axe);
    for (const at of JSON.parse(await page.js(CONTRAST))) out.push(`${view.name} (${scheme})  [low-contrast]  ${at}`);
  }
  return out;
}

async function scan(axe) {
  const api = { "/api/status": await signedInStatus() };
  const problems = [];
  let count = 0;
  for (const size of SIZES) {
    const cfg = { base: BASE, api, wait: 500, size, a11yIgnore: [], a11yExclude: [], views: views() };
    const r = await withBrowser({ port: 9577, browser: "" }, cfg, async (page) => ({ ...(await run(page, cfg, axe)), low: await lowContrast(page, cfg, axe) }));
    problems.push(...[...r.problems, ...r.low].map((p) => `${size[0]}px  ${p}`));
    count += r.views;
  }
  return { problems, count };
}

async function main() {
  const axePath = findAxe("", process.env, ROOT);
  if (!axePath) throw new Error("no axe-core: run npm install");
  // The source server on the built dist/, with its own data folder in the gitignored temp/: never data/.
  const env = { ...process.env, M365GOV_DEMO: "1", M365GOV_PORT: String(PORT), M365GOV_DATA_DIR: path.join(ROOT, "temp", "a11y-data") };
  const child = spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "server", "index.ts")], { cwd: ROOT, env, stdio: "pipe" });
  child.stdout.resume();
  let log = "";
  child.stderr.on("data", (d) => { log += d; });
  child.on("error", (e) => { log += e.message; });
  try {
    await waitForServer();
    const { problems, count } = await scan(readFileSync(axePath, "utf8"));
    if (problems.length) {
      console.log(`Accessibility rules broken:\n${problems.join("\n")}`);
      process.exitCode = 1;
    } else console.log(`OK: ${count} screen(s) at ${SIZES.map((s) => `${s[0]}px`).join(" and ")}, light and dark: no WCAG A/AA violation, no console error.`);
  } catch (err) {
    console.error(`check-a11y-all: ${err.message}\n${log}`);
    process.exitCode = 2;
  } finally {
    child.kill();
  }
}

await main();
