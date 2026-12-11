// WCAG A/AA scan of the screens with data: starts the server on the built app (dist/, from
// `npm run build`) in demo mode on its own test port, opens each navigation view, the item panel of
// each view, a group row opened, the Settings tabs, the banner's failed requests and the Scan sites
// panel, and runs the axe scan of check-a11y.mjs on each, in light and dark, at 1440 and 390 px. On
// a part of them it also holds the element contracts of check-elements.mjs (design-check.json
// "elements"). Invented demo data only.
// design-check.json has no data (an empty "api"), so `npm run check:design` saw the app's first
// screen only: a panel's Close button was never scanned (operator, 2026-12-11).
//
// The status is answered signed in and not in demo (an invented .example account), so the controls a
// signed-in person sees (Sign out, Scan sites, Scan again) are scanned too; every other read goes to
// the demo server. Writes are refused by the browser stub (api-stubs.mjs).
//
//   npm run check:a11y        the screens the files changed since the last full pass reach (a11yScope.mjs)
//   npm run check:a11y:full   every screen; the release runs it
//   add -- --force            scan even the screens that passed on this same build
// A pass is kept in temp/a11y-stamp.json: a full pass by its commit, the screens of a later pass by
// the build (dist/) they passed on, so an unchanged build is not scanned twice.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FINDINGS_VIEW, VIEW_DEFS, viewModule } from "../shared/registry.ts";
import { ALL, screensFor } from "./a11yScope.mjs";
import { DIST_DIR, INDEX_FILE } from "./paths.mjs";
import { findAxe, run } from "../tools/design/check-a11y.mjs";
import { open, withBrowser } from "../tools/design/check-design-rules.mjs";
import { notChecked, run as runElements, splitAccepted } from "../tools/design/check-elements.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 9576;
const BASE = `http://127.0.0.1:${PORT}`;
const SIZES = [[1440, 900], [390, 844]];
const READY = "table, .kit-empty, .kit-notice";
const STAMP = path.join(ROOT, "temp", "a11y-stamp.json");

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

/**
 * Every screen: { name, module, home, elements, path, ready, steps }. `elements`: the element
 * contracts run here too. design: on one view of each kind, not on all 50 screens: each contract
 * loads its view again, so all screens took about 20 minutes.
 */
export function screens() {
  const out = [];
  const firstOf = new Set();
  for (const [id, def] of Object.entries(VIEW_DEFS)) {
    const module = viewModule(id);
    const at = `/#${encodeURIComponent(id)}`;
    const sample = id === FINDINGS_VIEW || (module !== null && !firstOf.has(module));
    if (module !== null) firstOf.add(module);
    out.push({ name: id, module, home: id === FINDINGS_VIEW, elements: sample, path: at, ready: READY });
    out.push({ name: `${id}: item panel`, module, elements: sample, path: at, ready: READY, steps: [{ clickSelector: ".table-open" }, { wait: 400 }] });
    if (def.group) out.push({ name: `${id}: group opened`, module, elements: id === FINDINGS_VIEW, path: at, ready: READY, steps: [{ clickSelector: ".group-table__chevron" }, { wait: 300 }] });
  }
  const atHome = (name, steps) => ({ name, module: null, elements: true, path: "/", ready: READY, steps });
  out.push(atHome("settings: appearance", [{ clickSelector: ".settings__button" }, { wait: 300 }]));
  out.push(atHome("settings: modules", [{ clickSelector: ".settings__button" }, { clickSelector: ".settings-window__tab:nth-child(2)" }, { wait: 300 }]));
  out.push(atHome("settings: app registration", [{ clickSelector: ".settings__button" }, { clickSelector: ".settings-window__tab:nth-child(3)" }, { wait: 300 }]));
  out.push(atHome("banner: failed requests", [{ clickSelector: ".request-failures > summary" }, { wait: 300 }]));
  out.push(atHome("scan sites", [{ click: "Scan sites" }, { wait: 400 }]));
  return out.map((s) => ({ home: false, ...s }));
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

/** The element contracts on the screens marked `elements`, at the first size: problems and what was not checked. */
async function elementPass(page, cfg, design) {
  const views = cfg.views.filter((v) => v.elements);
  if (!views.length || !Object.keys(design.elements ?? {}).length) return { problems: [], accepted: [], notChecked: [] };
  const ecfg = { ...cfg, elements: design.elements, accept: design.accept, views };
  const r = await runElements(page, ecfg);
  const { broken, accepted } = splitAccepted(r.problems, design.accept);
  return { problems: broken, accepted, notChecked: notChecked(r, ecfg) };
}

async function scan(axe, chosen, design) {
  const api = { "/api/status": await signedInStatus() };
  const problems = [];
  let count = 0;
  let elements = null;
  for (const size of SIZES) {
    const cfg = { base: BASE, api, wait: 500, size, a11yIgnore: [], a11yExclude: [], views: chosen };
    const r = await withBrowser({ port: 9577, browser: "" }, cfg, async (page) => ({
      ...(await run(page, cfg, axe)), low: await lowContrast(page, cfg, axe), el: elements ? null : await elementPass(page, cfg, design),
    }));
    problems.push(...[...r.problems, ...r.low].map((p) => `${size[0]}px  ${p}`));
    elements ??= r.el;
    count += r.views;
  }
  return { problems: [...problems, ...elements.problems.map((p) => `elements  ${p}`)], count, elements };
}

// ---------- what to scan ----------

/** Files changed since a commit, untracked ones included (paths from the repo root). */
const changedSince = (commit) => [...git(["diff", "--name-only", commit]), ...git(["ls-files", "--others", "--exclude-standard"])];

const git = (args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).split("\n").map((l) => l.trim()).filter(Boolean);

/** A hash of the built app: the same build gives the same hash. */
function distHash() {
  const dir = path.join(ROOT, DIST_DIR);
  const h = createHash("sha256");
  for (const f of readdirSync(dir, { recursive: true }).map(String).sort()) {
    const p = path.join(dir, f);
    try { h.update(f).update(readFileSync(p)); } catch { /* a folder */ }
  }
  return h.digest("hex");
}

function readStamp() {
  try { return JSON.parse(readFileSync(STAMP, "utf8")); } catch { return {}; }
}

/** The screens to scan, and why: every screen, the ones the changes reach, minus those passed on this build. */
function choose(all, o, stamp, dist) {
  let names = all.map((s) => s.name);
  let why = "every screen";
  if (!o.full) {
    const since = stamp.full?.commit;
    const scope = since ? screensFor(changedSince(since), all) : ALL;
    if (scope !== ALL) { names = scope; why = `the screens the changes since ${since.slice(0, 7)} reach`; }
    else why = since ? "every screen (a change reaches all, or cannot be placed)" : "every screen (no full pass recorded yet)";
  }
  const passed = !o.force && stamp.build?.dist === dist ? new Set(stamp.build.screens) : new Set();
  return { chosen: all.filter((s) => names.includes(s.name) && !passed.has(s.name)), why, skipped: names.filter((n) => passed.has(n)).length };
}

function writeStamp(stamp, dist, chosen, full) {
  const sameBuild = stamp.build?.dist === dist ? stamp.build.screens : [];
  const next = { ...stamp, build: { dist, screens: [...new Set([...sameBuild, ...chosen.map((s) => s.name)])] } };
  if (full) next.full = { commit: git(["rev-parse", "HEAD"])[0], dirty: git(["status", "--porcelain"]).length > 0 };
  writeFileSync(STAMP, JSON.stringify(next, null, 2));
}

function report(problems, count, elements, why) {
  for (const a of elements.accepted) console.log(`elements: accepted, for a person to judge: ${a}`);
  if (elements.notChecked.length) console.log(`elements not checked (${elements.notChecked.length}):\n${elements.notChecked.map((l) => `  ${l}`).join("\n")}`);
  if (problems.length) {
    console.log(`Accessibility or element rules broken:\n${problems.join("\n")}`);
    return 1;
  }
  console.log(`OK: ${count} screen(s) (${why}) at ${SIZES.map((s) => `${s[0]}px`).join(" and ")}, light and dark: no WCAG A/AA violation, no console error; element contracts held.`);
  return 0;
}

async function main() {
  const o = { full: process.argv.includes("--full"), force: process.argv.includes("--force") };
  const axePath = findAxe("", process.env, ROOT);
  if (!axePath) throw new Error("no axe-core: run npm install");
  if (!existsSync(path.join(ROOT, DIST_DIR, INDEX_FILE))) throw new Error("no build: run npm run build");
  const all = screens();
  const stamp = readStamp();
  const dist = distHash();
  const { chosen, why, skipped } = choose(all, o, stamp, dist);
  const passedNote = skipped ? ` ${skipped} passed on this same build already (add -- --force to scan them again).` : "";
  if (!chosen.length) {
    console.log(`Skipped: no screen to scan (${why}).${passedNote}`);
    return;
  }
  console.log(`Scanning ${chosen.length} of ${all.length} screens: ${why}.${passedNote}`);
  const design = JSON.parse(readFileSync(path.join(ROOT, "design-check.json"), "utf8"));
  // The source server on the built dist/, with its own data folder in the gitignored temp/: never data/.
  const env = { ...process.env, M365GOV_DEMO: "1", M365GOV_PORT: String(PORT), M365GOV_DATA_DIR: path.join(ROOT, "temp", "a11y-data") };
  const child = spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "server", "index.ts")], { cwd: ROOT, env, stdio: "pipe" });
  child.stdout.resume();
  let log = "";
  child.stderr.on("data", (d) => { log += d; });
  child.on("error", (e) => { log += e.message; });
  try {
    await waitForServer();
    const { problems, count, elements } = await scan(readFileSync(axePath, "utf8"), chosen, design);
    process.exitCode = report(problems, count, elements, why);
    if (process.exitCode === 0) writeStamp(stamp, dist, chosen, o.full || chosen.length + skipped === all.length);
  } catch (err) {
    console.error(`check-a11y-all: ${err.message}\n${log}`);
    process.exitCode = 2;
  } finally {
    child.kill();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
