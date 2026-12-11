// Element contracts: the measurable lines of the element specs (rules/elements/), measured in a
// rendered page (element-contracts.mjs holds them; sync/rule-checks.json "elements" says which spec
// line each one holds). Sizes and radii against the project's own tokens, ARIA roles and names,
// and a few keys and clicks (a disabled press runs no handler, arrows move a roving group).
//
//   node scripts/check-elements.mjs --config design-check.json [--only tag,tag] [--port 9565] [--browser <path>]
//   node scripts/check-elements.mjs --gallery     the kit gallery: every contract holds on the kit,
//                                                 and none holds on the same page stripped of the
//                                                 kit's styles, scripts and ARIA (its self-test)
//
// design-check.json names the project's own selector per element (check-design-rules.mjs documents
// the rest of the file); for an overlay it is the trigger that opens one. "kit" means the project
// carries the kit: its own classes are used. A contract about some instances only (the disabled
// ones, the pressed ones) narrows the project's selector by its `pick`. Buttons whose role makes
// them another element (switch, tab, option, menu item) are left out of the button contracts, but a
// plain "button" still takes in section headers and colour swatches: on an app without the kit,
// name the push buttons narrowly (".btn", "[data-variant]") or read those failures with care.
//   "elements": { "el-button": ".btn", "el-dialog": "[data-opens-dialog]", "el-tabs": "[role=tablist]", "el-card": "kit" }
// `node sync/audit.mjs <project> --init-config <file>` writes a starter from the project's files.
// "accept": { "nav-current": "DESIGN.md: the current item is ink" } reports a contract the project
// deliberately departs from (recorded in its DESIGN.md) for a person to judge, with the reason, not as
// broken; the reason is required.
// A contract whose element is not named, or whose selector matches nothing on any view, is listed
// as not checked, never as a pass. "brand": true allows the brand register's larger text.
// It clicks the named overlay triggers, switches and disclosures and sends arrow keys to roving
// groups; it presses aria-disabled and busy buttons to see that no handler runs. Run it against the
// dev server or the built app on a test port, never the person's live instance.
// Exit 0 = every contract tried holds; 1 = one is broken (view, contract, element, what); 2 = setup,
// or nothing was tried.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { open, withBrowser } from './check-design-rules.mjs';
import { staticHandler } from './design-checks.mjs';
import { CONTRACTS } from './element-contracts.mjs';

export const TAGS = CONTRACTS.map((c) => c.tag);
const DEFAULTS = { base: '', api: null, wait: 500, size: [1440, 900], brand: false, elements: {}, views: [] };

// The helpers a contract's test gets as h. Tokens are read through a probe element beside the one
// measured, so a token redefined in a theme or a scope resolves as the element sees it.
export const HELP = (brand) => `window.__ec = (() => {
  const px = (v) => parseFloat(v) || 0;
  const cs = (e, p) => getComputedStyle(e, p);
  const seen = (e) => { if (!e || !e.isConnected) return false; const r = e.getBoundingClientRect(); const s = cs(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  // In the accessibility tree: not inside a hidden, inert or aria-hidden subtree (a view kept mounted
  // while another shows is only out of it when it carries one of these).
  const exposed = (e) => !!e && !e.closest('[hidden], [inert], [aria-hidden="true"]');
  // A modal is open (a view's steps opened one): the page behind is inert, so page-level contracts
  // (skip link, view switching) are judged in the views without one, not failed here (a test audit).
  const modalOpen = () => [...document.querySelectorAll('dialog[open], [aria-modal="true"]')]
    .some((d) => seen(d) && (d.tagName === 'DIALOG' ? d.matches(':modal') : true));
  const host = (ctx) => { let p = ctx && (ctx.matches('input, select, textarea, img, svg') ? ctx.parentElement : ctx); return p || document.body; };
  const token = (name, ctx) => cs(ctx || document.documentElement).getPropertyValue(name).trim();
  const probeOf = (ctx) => { const p = document.createElement('span'); p.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;display:block'; host(ctx).append(p); return p; };
  // A token the project does not define cannot be compared: len is NaN and col null, and the
  // comparisons below treat that as "not judged" (a test audit of an app on its own palette, 23 Nov 2026).
  const len = (name, ctx) => { if (!token(name, ctx)) return NaN; const p = probeOf(ctx); p.style.width = 'var(' + name + ')'; const v = px(cs(p).width); p.remove(); return v; };
  const col = (name, ctx) => { if (!token(name, ctx)) return null; const p = probeOf(ctx); p.style.color = 'var(' + name + ')'; const v = cs(p).color; p.remove(); return v; };
  const near = (a, b, tol = 0.6) => Number.isNaN(b) || Math.abs(a - b) <= tol;
  const has = (name, ctx) => !!token(name, ctx);
  const isCol = (v, name, ctx) => { const c = col(name, ctx); return c === null || v === c; };
  const anyCol = (v, names, ctx) => { const cs = names.map((n) => col(n, ctx)).filter((c) => c !== null); return !cs.length || cs.includes(v); };
  const inr = (v, lo, hi) => v >= lo - 0.25 && v <= hi + 0.25;
  const fs = (e) => px(cs(e).fontSize);
  const controlHeight = (H, e) => { const hs = ['--control-h-sm', '--control-h', '--control-h-lg'].map((t) => len(t, e)).filter((v) => v > 0);
    return (hs.length ? hs : [28, 32, 36]).some((v) => Math.abs(H - v) <= 0.6); };
  const fw = (e) => Number(cs(e).fontWeight) || 400;
  const name = (e) => { const l = e.getAttribute('aria-label'); if (l && l.trim()) return l.trim();
    const by = e.getAttribute('aria-labelledby'); if (by) return by.split(/\\s+/).map((id) => document.getElementById(id)?.textContent.trim() || '').join(' ').trim();
    if (e.id) { const lab = document.querySelector('label[for="' + e.id + '"]'); if (lab) return lab.textContent.trim(); }
    // A wrapping <label> names its control too (a label row around a switch button).
    if (e.labels && e.labels.length) return [...e.labels].map((l) => l.textContent.trim()).join(' ').replace(/\\s+/g, ' ');
    return (e.textContent || '').trim().replace(/\\s+/g, ' '); };
  const where = (e) => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\\s+/)[0] : '') + ' "' + name(e).slice(0, 28) + '"';
  const textBox = (e) => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.nodeValue.trim() || n.parentElement.closest('svg')) continue; const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(); if (b.width > 0) return b; } return null; };
  const key = (e, k, o = {}) => { e.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o })); e.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true, cancelable: true, ...o })); };
  const pressBlocked = (e) => { let ran = false; const f = () => { ran = true; }; e.addEventListener('click', f); e.click(); e.removeEventListener('click', f); return !ran; };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const OVERLAY = 'dialog[open], [role=dialog], [role=alertdialog], [role=menu], [role=listbox]';
  // The overlay already open for t (a view's steps opened it), or null. Clicking the trigger again
  // toggled a menu shut, and clicking an open dialog (the selector named the dialog) opened nothing:
  // both read as "nothing opened" (a test audit, 24 Nov 2026). The overlay is t itself, the one its
  // aria-controls names, the one its aria-expanded="true" popup trigger shows, or the open overlay
  // that holds t when t opens nothing of its own.
  const BOX = 'dialog, [role=dialog], [role=alertdialog], [role=menu], [role=listbox]';
  const shown = (x) => !!x && (seen(x) || x.open === true);
  const menuKind = (t) => /^(menu|listbox|true)$/.test(t.getAttribute('aria-haspopup') || '');
  const alreadyOpen = (t) => {
    if (t.matches(BOX) && shown(t)) return t;
    const id = t.getAttribute('aria-controls'); const named = id && document.getElementById(id.split(/\\s+/)[0]);
    if (named && named.matches(BOX) && shown(named)) return named;
    if (t.hasAttribute('aria-haspopup') && t.getAttribute('aria-expanded') === 'true')
      return [...document.querySelectorAll(menuKind(t) ? '[role=menu], [role=listbox]' : 'dialog[open], [role=dialog], [role=alertdialog]')].find((x) => seen(x) && !x.contains(t)) || null;
    const holder = t.parentElement?.closest(BOX);
    return holder && shown(holder) && !t.matches('[aria-haspopup], [aria-expanded], [aria-controls]') ? holder : null;
  };
  // Scrolled into view first and given time to settle: an open menu closes on scroll.
  const openFor = async (t) => { const open = alreadyOpen(t); if (open) return open;
    const before = new Set([...document.querySelectorAll(OVERLAY)].filter(seen)); t.scrollIntoView({ block: 'center' }); await wait(150); t.click(); await wait(320);
    const id = t.getAttribute('aria-controls'); const named = id && document.getElementById(id.split(/\\s+/)[0]);
    if (named && (seen(named) || named.open)) return named;
    return [...document.querySelectorAll(OVERLAY)].find((x) => seen(x) && !before.has(x)) || null; };
  const close = async (d, t) => { (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await wait(280);
    if (d.tagName === 'DIALOG' && d.open) { d.close(); await wait(50); } else if (seen(d) && t) { t.click(); await wait(200); } };
  // The nav that switches views inside scope, in either form an app shell takes: a list in the page
  // with a current item, or a button in the nav that opens the list (a menu or a workspace switcher
  // dialog), whose current item is in that overlay. { nav, cur, items, overlay, trigger } with items
  // the current item's own list, or null; an opened overlay stays open for the caller to close.
  const NAV_ITEM = 'a[href], button';
  // The current item's siblings: its own list, else every item of the nav or overlay it sits in (a
  // current item outside the list the others share found no sibling, a test audit, 24 Nov 2026).
  const listOf = (cur, root) => { const own = [...(cur.closest('ul, ol, [role=list], [role=menu], [role=listbox]') || cur.parentElement).querySelectorAll(NAV_ITEM)].filter(seen);
    return own.length > 1 || !root ? own : [...root.querySelectorAll(NAV_ITEM)].filter(seen); };
  // Navs that switch views: exposed, with items, and not only tabs (side-panel tabs are no view nav).
  const viewNavs = (scope) => [...scope.querySelectorAll('nav, [role=navigation]')].filter((n) => exposed(n) && [...n.querySelectorAll(NAV_ITEM)].some((i) => seen(i) && i.getAttribute('role') !== 'tab'));
  const navView = async (scope) => {
    const navs = viewNavs(scope);
    const inPage = navs.map((nav) => ({ nav, cur: nav.querySelector('[aria-current=page]') })).find((v) => v.cur);
    if (inPage) return { ...inPage, items: listOf(inPage.cur, inPage.nav), overlay: null, trigger: null };
    for (const nav of navs) {
      const trigger = [...nav.querySelectorAll('[aria-haspopup], [aria-expanded]')].find(seen);
      const overlay = trigger && await openFor(trigger);
      const cur = overlay && overlay.querySelector('[aria-current=page]');
      if (cur) return { nav, cur, items: listOf(cur, overlay), overlay, trigger };
      if (overlay) await close(overlay, trigger);
    }
    return null;
  };
  // A view that no nav leads to (a landing page reached by the logo, a 404, a page linked only from
  // the footer site map) has nothing to mark current: no link in a view nav outside the footer points
  // at this page, anchors to an element on the page (a contents list) left out. Any other hash link
  // may be a hash route, so it counts as leading here and the view is still judged. Four public pages
  // of a canvas app failed nav-current for it while the pages its nav names passed (27 Nov 2026).
  const bare = (p) => (p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p);
  const leadsHere = (a) => { const raw = a.getAttribute('href') || ''; if (!raw) return false;
    if (raw.startsWith('#')) return !(raw.length > 1 && document.getElementById(decodeURIComponent(raw.slice(1))));
    try { const u = new URL(a.href, location.href); return u.origin === location.origin && bare(u.pathname) === bare(location.pathname); } catch { return false; } };
  const offNav = (scope) => { const navs = viewNavs(scope).filter((n) => !n.closest('footer, [role=contentinfo]'));
    return navs.length > 0 && !navs.some((n) => [...n.querySelectorAll('a[href]')].some(leadsHere)); };
  // A real activation: focus on e, then a trusted Enter from the browser (check-elements sends it
  // through the __ecKey binding), as a keyboard user chooses it. A programmatic click() gave no focus
  // and no trusted event, so an app's focus handling never ran (a test audit, 24 Nov 2026). Without
  // the binding, focus and click.
  const press = async (e) => { e.scrollIntoView({ block: 'center' }); e.focus({ focusVisible: true });
    if (typeof window.__ecKey !== 'function') { e.click(); await wait(300); return; }
    await new Promise((res) => { const id = String(Math.random()); const done = (window.__ecDone ??= {}); done[id] = () => { delete done[id]; res(); };
      window.__ecKey(JSON.stringify({ id, key: 'Enter' })); setTimeout(res, 3000); });
    await wait(300); };
  // Text that is only for assistive tech (an sr-only label or description): not drawn, so not help text.
  const srOnly = (e) => { const r = e.getBoundingClientRect(); const s = cs(e); return r.width <= 1 || r.height <= 1 || /rect\\(0/.test(s.clip) || /inset\\(50%\\)/.test(s.clipPath); };
  // A test's checks as small functions, each returning its problem text or a falsy value.
  const probe = (list) => list.map((f) => f()).filter(Boolean);
  // A test's checks as a list of rows, kept in order: [bad, problem] (the problem a string, or a
  // function when its text reads what bad guarded), or a problem string ('' for none). A checklist
  // of rows keeps a test's branches in h, not in every contract.
  const problem = (r) => { if (!Array.isArray(r)) return r; if (!r[0]) return ''; return typeof r[1] === 'function' ? r[1]() : r[1]; };
  const rows = (list) => list.map(problem).filter(Boolean);
  // Each element's rows from fn(e), every problem led by where the element is.
  const per = (els, fn) => els.flatMap((e) => rows(fn(e)).map((x) => where(e) + ': ' + x));
  const each = async (els, fn) => { const out = []; for (const e of els) for (const x of await fn(e)) out.push(where(e) + ': ' + x); return out; };
  // A size spec: a number is that size (near), [lo, hi] a range, [lo, hi, brandHi] a range whose top
  // is brandHi in the brand register.
  const brand = ${brand ? 'true' : 'false'};
  const fits = (v, s) => { if (typeof s === 'number') return near(v, s); return inr(v, s[0], brand && s[2] ? s[2] : s[1]); };
  // The type checks most contracts share, on a part that may be absent (then no problem):
  // "label 15px", "label 15px at 400" (under weight w), "label 15px in rgb(…)" (off the token colour t).
  const sized = (x, label, s) => (x && !fits(fs(x), s) ? label + ' ' + fs(x) + 'px' : '');
  const weighed = (x, label, s, w = 600) => (x && (!fits(fs(x), s) || fw(x) < w) ? label + ' ' + fs(x) + 'px at ' + fw(x) : '');
  const toned = (x, label, s, t) => (x && (!fits(fs(x), s) || !isCol(cs(x).color, t, x)) ? label + ' ' + fs(x) + 'px in ' + cs(x).color : '');
  return { px, cs, seen, exposed, modalOpen, navView, viewNavs, offNav, has, len, col, isCol, anyCol, near, in: inr, fits, fs, fw, sized, weighed, toned, controlHeight, probe, rows, per, name, where, textBox, key, pressBlocked, press, srOnly, wait, openFor, close, each, brand };
})(); true`;

// With a modal open (a view's steps opened one), the page behind it is inert: focus and keys cannot
// reach it, so its elements are judged in the views without a modal, never failed here (a segmented
// control in the top bar "did not move on ArrowRight" behind an open dialog, a test audit).
const runOne = (c, sel, pick) => `(async () => { const pick = ${JSON.stringify(pick || '')}; const skip = ${JSON.stringify(c.skip || '')};
  const behindModal = (e) => __ec.modalOpen() && e.tagName !== 'BODY' && !e.closest('dialog:modal, [aria-modal="true"]');
  const els = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => (__ec.seen(e) || e.tagName === 'BODY') && !behindModal(e) && (!pick || e.matches(pick)) && (!skip || !e.matches(skip)));
  if (!els.length) return JSON.stringify(null);
  const test = (${c.test.toString()});
  return JSON.stringify(await test(els, __ec)); })()`;

async function runContract(page, c, sel, pick) {
  try { return JSON.parse(await page.js(runOne(c, sel, pick))); } catch (e) { return [`the contract failed to run: ${e.message.slice(0, 160)}`]; }
}

/** The contracts in one view: { tag: null (nothing matched) | [problems] }. A fresh load per element.
 *  A contract with problems runs once more after 500ms on a fresh load: a slow machine may not have
 *  set up the page's scripts yet (a full test run once left a tree without its tab stop), while a
 *  real fault shows both times. */
/** A fresh load of the view, then (when the config names one) up to 5 s for the page's own
 *  scripts to report ready: under a loaded machine the kit's parts started after the first
 *  contracts ran (a full test run, 23 Nov 2026). */
async function load(page, cfg, view) {
  await open(page, cfg, view, cfg.size);
  if (!cfg.readyScript) return;
  for (let i = 0; i < 50 && !(await page.js(cfg.readyScript).catch(() => false)); i++) await page.wait(100);
}

async function viewContracts(page, cfg, view, list) {
  const out = {};
  let last = '';
  for (const { c, sel, pick } of list) {
    if (c.el !== last || c.trigger) { await load(page, cfg, view); last = c.el; }
    await page.js(HELP(cfg.brand));
    out[c.tag] = await runContract(page, c, sel, pick);
    if (!out[c.tag]?.length || cfg.noRetry) continue;
    await load(page, cfg, view);
    await page.wait(500);
    await page.js(HELP(cfg.brand));
    out[c.tag] = await runContract(page, c, sel, pick);
  }
  return out;
}

/** Every view: problems, the tags tried (an element matched somewhere) and why the others were not. */
/** The selector a contract runs on: the gallery's (true), the kit's own classes without the gallery's
 *  section scope ("kit", for a project that carries the kit), or the project's selector, narrowed by
 *  the contract's `pick` to the instances it is about (the disabled ones, the ones with an icon). */
export function selectorOf(c, named) {
  if (named === true) return { c, sel: c.sel };
  if (named === 'kit') return { c, sel: c.sel.replace(/#el-[a-z-]+\s+/g, '') };
  return { c, sel: named, pick: c.pick };
}

const picked = (cfg) => CONTRACTS.filter((c) => !cfg.only || cfg.only.includes(c.tag));

/** The __ecKey binding h.press calls: the browser sends a trusted key to the focused element, then
 *  the page's promise resolves. Needs the page's event stream (page.on); without it h.press clicks. */
async function keyBridge(page) {
  if (typeof page.on !== 'function' || page.keyBridge) return;
  page.keyBridge = true;
  await page.S('Runtime.enable');
  await page.S('Runtime.addBinding', { name: '__ecKey' });
  page.on('Runtime.bindingCalled', async ({ name, payload }) => {
    if (name !== '__ecKey') return;
    const { id } = JSON.parse(payload);
    const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
    try {
      await page.S('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...key });
      await page.S('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    } catch { /* the page went away: its promise times out on its own */ } finally { await page.js(`window.__ecDone?.[${JSON.stringify(id)}]?.(), true`).catch(() => {}); }
  });
}

export async function run(page, cfg) {
  const list = picked(cfg).filter((c) => cfg.elements[c.el]).map((c) => selectorOf(c, cfg.elements[c.el]));
  const result = { problems: [], tried: new Set(), skipped: new Map(), checks: 0 };
  for (const c of picked(cfg)) if (!cfg.elements[c.el]) result.skipped.set(c.tag, `design-check.json "elements" names no selector for ${c.el}`);
  await keyBridge(page);
  // A contract that finds its element but not the thing it is about returns { na: why }: not
  // checked, with that reason (an app with only side-panel tabs has no view nav to mark current).
  const na = new Map();
  for (const view of cfg.views) if (view.elements !== false) record(result, na, view, await viewContracts(page, cfg, view, list));
  for (const { c, sel } of list) if (!result.tried.has(c.tag)) result.skipped.set(c.tag, na.get(c.tag) ?? `"${sel}" matched nothing on any view`);
  return result;
}

/** One view's contract results into the run's: problems, the tags tried, and the n/a reasons. */
function record(result, na, view, found) {
  for (const [tag, probs] of Object.entries(found)) {
    if (probs?.na) { na.set(tag, probs.na); continue; }
    if (probs === null) continue;
    result.tried.add(tag); result.checks++;
    for (const p of probs) result.problems.push(`${view.name}  [${tag}]  ${p}`);
  }
}

export const notChecked = (r, cfg = {}) => picked(cfg).map((c) => c.tag).filter((t) => !r.tried.has(t)).map((t) => `[${t}] ${r.skipped.get(t) ?? 'nothing to try'}`);

// ---------- the kit gallery: kept, and stripped of the kit ----------

// The stripped page: kit.css and the kit's scripts never load, and every role, aria-*, type, for
// and tabindex attribute and every legend and caption is removed, so a contract that still holds there measures nothing the kit does.
const STRIP = `document.querySelectorAll('legend, caption').forEach((e) => e.remove()); for (const e of document.querySelectorAll('*')) for (const a of [...e.attributes]) if (/^(role|aria-.*|type|for|tabindex|datetime|scope|name)$/.test(a.name) && !(a.name === 'type' && e.tagName === 'INPUT')) e.removeAttribute(a.name); true`;

async function galleryRun(o, base) {
  const elements = Object.fromEntries(CONTRACTS.map((c) => [c.el, true]));
  const cfg = { ...DEFAULTS, wait: 600, elements, only: o.only, views: [{ name: 'kit', url: `${base}/ui-kit/examples.html`, ready: '#el-button' }] };
  return withBrowser(o, cfg, async (page) => {
    const kept = await run(page, { ...cfg, readyScript: '!!window.__kitApi' }); // kit.js sets it once its parts started
    await page.S('Network.enable');
    await page.S('Network.setBlockedURLs', { urls: ['*kit.css', '*kit.js', '*/kit/*.js', '*kit-charts.*'] });
    await page.S('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('DOMContentLoaded', () => { ${STRIP} });` });
    const stripped = await run(page, { ...cfg, noRetry: true }); // every contract should fail here: no second try
    return { kept, stripped };
  });
}

async function gallery(o) {
  const templates = normalize(resolve(import.meta.dirname, '..'));
  const server = createServer(staticHandler(templates, {}));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const { kept, stripped } = await galleryRun(o, base);
    return galleryReport(o, kept, stripped);
  } finally { server.close(); }
}

/** The gallery verdict: every contract found and holding on the kit, none holding once it is stripped. */
function galleryReport(o, kept, stripped) {
  const untried = notChecked(kept, { only: o.only });
  const holdsBare = picked({ only: o.only }).map((c) => c.tag).filter((t) => stripped.tried.has(t) && !stripped.problems.some((p) => p.includes(`[${t}]`)));
  printFindings(untried, kept.problems, holdsBare);
  const good = !untried.length && !kept.problems.length && !holdsBare.length;
  console.log(good ? `OK: all ${picked({ only: o.only }).length} element contracts hold on the kit gallery, and none holds without the kit.` : 'FAIL: see above.');
  return good ? 0 : 1;
}

function printFindings(untried, broken, holdsBare) {
  const list = (lines) => lines.map((l) => '  ' + l).join('\n');
  if (untried.length) console.log(`Not found in the gallery (${untried.length}):\n${list(untried)}`);
  if (broken.length) console.log(`Broken on the kit (${broken.length}):\n${list(broken)}`);
  if (holdsBare.length) console.log(`Hold without the kit, so they prove nothing (${holdsBare.length}): ${holdsBare.join(', ')}`);
}

// ---------- command line ----------

function parseArgs(argv) {
  const o = { config: '', port: 9565, browser: '', gallery: false, only: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--config') o.config = argv[++i];
    else if (a === '--port') o.port = Number(argv[++i]);
    else if (a === '--browser') o.browser = argv[++i];
    else if (a === '--gallery' || a === '--self-test') o.gallery = true;
    else if (a === '--only') o.only = argv[++i].split(',');
    else { console.error(`Unknown argument: ${a}`); process.exit(2); }
  }
  return o;
}

/** "accept": { "<contract tag>": "<why>" } in design-check.json: a deviation the project decided on
 *  (written in its DESIGN.md) is reported for a person to judge, with its reason, not as broken. A
 *  dark current nav item that DESIGN.md asks for had failed nav-current on every run (a test audit). */
export function splitAccepted(problems, accept = {}) {
  const tagOf = (p) => p.match(/\[([\w-]+)\]/)?.[1];
  const accepted = problems.filter((p) => accept[tagOf(p)]).map((p) => `${p} (accepted: ${accept[tagOf(p)]})`);
  return { broken: problems.filter((p) => !accept[tagOf(p)]), accepted };
}

function loadConfig(o) {
  if (!o.config) { console.error('Give --config <design-check.json> (or --gallery).'); process.exit(2); }
  const cfg = { ...DEFAULTS, ...JSON.parse(readFileSync(o.config, 'utf8')) };
  if (!Object.keys(cfg.elements).length) { console.error('design-check.json has no "elements": name a selector per element (e.g. "el-button": ".btn").'); process.exit(2); }
  if (!cfg.views.some((v) => v.elements !== false)) { console.error('The config lists no views: nothing would be checked.'); process.exit(2); }
  const vague = Object.entries(cfg.accept ?? {}).filter(([, why]) => !(String(why).trim().length >= 10)).map(([t]) => t);
  if (vague.length) { console.error(`"accept" needs a reason of a sentence for: ${vague.join(', ')}`); process.exit(2); }
  return cfg;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.gallery) process.exit(await gallery(o));
  const cfg = { ...loadConfig(o), only: o.only };
  const r = await withBrowser(o, cfg, (page) => run(page, cfg));
  const missing = notChecked(r, cfg);
  if (missing.length) console.log(`Not checked (${missing.length}):\n${missing.map((l) => '  ' + l).join('\n')}`);
  if (!r.checks) { console.log('Nothing was tried: an empty run is not a pass.'); process.exit(2); }
  const { broken, accepted } = splitAccepted(r.problems, cfg.accept);
  if (accepted.length) console.log(`For a person to judge (${accepted.length}; accepted by the project, not failures):\n${accepted.map((l) => '  ' + l).join('\n')}`);
  if (broken.length) { console.log('Element contracts broken:\n' + broken.join('\n')); process.exit(1); }
  console.log(`OK: ${r.tried.size} element contracts held over ${cfg.views.length} view(s).`);
  process.exit(0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(`check-elements: ${e.message}`); process.exit(2); });
}
