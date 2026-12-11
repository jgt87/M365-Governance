// Rendered interaction checks: rules about how a page answers the mouse and the keyboard, which
// neither reading the source nor a still render can hold (rules/interaction.md, rules/ui.md;
// docs/02, docs/17 §5–§6, docs/19 §7). Real input goes in through the browser's debug protocol
// (trusted events, as a person makes them), and each rule is a measurement:
//   menu               a menu opens, ArrowDown moves into it, and Esc (focus back on its trigger),
//                      Tab and an outside pointerdown close it
//   menu-rows          its rows are 32–36px high (its own tag, so a logged row-height deviation
//                      does not also fail the closing rules, 26 Nov 2026)
//   menu-wheel         the wheel closes an open menu or popover
//   menu-clamp         an open menu stays 4px inside the window, at desktop and at phone width
//   dialog             a dialog is modal and named; Tab stays inside; Esc closes; focus returns
//   dialog-scroll      one scroll area per dialog, a close button in its header, the same height
//                      on every tab
//   tooltip-timing     a tooltip waits on the first hover, leaves after the pointer, and shows at
//                      once on keyboard focus
//   pointer-focus-ring a click that opens something leaves no focus ring behind, also once Shift
//                      alone is pressed after it, and none shows at load (only keyboard navigation
//                      shows one)
//   live-regions       live regions stay mounted; none is inserted already holding its message
//   press-paint        pressing a button changes only paint: never its box or its neighbours'
//   long-content       a table taller than the window keeps its header in view (sticky); very
//                      long prose lines are listed for a person (60–75ch)
//   drag-threshold     a drag starts after 4px, not before          (view "drag": [selectors])
//   drag-cursor        grab at rest, grabbing while dragging        (view "drag")
//   drag-keyboard      a dragged thing is focusable and moves by keys, or has move buttons
//   wheel-pan          Shift + wheel pans sideways, never zooms     (view "zoom": { selector, content })
//   zoom-clamp         Ctrl + wheel zoom stops at a limit inside 0.1–20; "+" steps ×1.2
//   context-menu       right-click on a surface opens the app's own menu (view "contextMenu": [selectors])
//   context-key        that surface takes focus, and Shift+F10 opens the same menu
//   lazy-loading       a tab or disclosure opened for the first time never shows a blank panel
//                      while its content loads (a loading state, aria-busy, a skeleton)
//   highlight-reach    while a search highlights results, the items outside them still answer the
//                      pointer (view "highlight": { input, items, query }, else the first search box)
// Menus, dialogs, tooltips, live regions and buttons are found on their own (aria-haspopup,
// role=menu/dialog/tooltip/status); "menus" and "dialogs" on a view add triggers by
// { "click": "<text>" } or { "clickSelector": "<css>" }. A rule with nothing to try on any view is
// listed as not checked, never as a pass.
//
//   node scripts/check-interaction.mjs --config design-check.json [--port 9561] [--browser <path>] [--verbose]
//   node scripts/check-interaction.mjs --self-test      proves each rule fails on a broken page
//
// It reads the views of design-check.json (check-design-rules.mjs documents the file); per view:
//   "drag": [".card"], "zoom": { "selector": ".board", "content": ".board-content" },
//   "contextMenu": [".canvas"], "menus": [{ "click": "More" }], "dialogs": [{ "click": "Settings" }],
//   "highlight": { "input": "#find", "items": ".result", "query": "alpha" }, "interaction": false skips the view.
// It clicks menu and dialog triggers, tabs, closed disclosures and the listed surfaces only, never
// other buttons; it types the query into the search box it names or finds; it
// presses buttons without releasing on them. Run it against the dev server or the built app on a
// test port with "api" answering, never the person's live instance. Exit 0 = every rule tried holds;
// 1 = a rule broke (view, rule, what was measured); 2 = setup, or nothing was tried.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { open, withBrowser } from './check-design-rules.mjs';
import { interactionPage } from './interaction-pages.mjs';

export const TAGS = ['menu', 'menu-rows', 'menu-wheel','menu-clamp', 'dialog', 'dialog-scroll', 'tooltip-timing', 'pointer-focus-ring', 'live-regions',
  'press-paint', 'long-content', 'drag-threshold', 'drag-cursor', 'drag-keyboard', 'wheel-pan', 'zoom-clamp', 'context-menu', 'context-key', 'lazy-loading', 'highlight-reach'];
const DEFAULTS = { base: '', api: null, wait: 300, settle: 250, size: [1440, 900], narrow: [390, 844], triggers: 3, views: [] };
const MENU_TRIGGERS = '[aria-haspopup]:not([aria-haspopup=false]):not([aria-haspopup=dialog])';
const DIALOG_TRIGGERS = '[aria-haspopup=dialog]';
const OPENERS = '[aria-haspopup]:not([aria-haspopup=false]), [aria-expanded], [role=tab]';
const TIP_HOSTS = '[aria-describedby], [data-tooltip], [data-tip], button[aria-label]';
const PRESSABLE = 'button:not([disabled]):not([aria-haspopup]):not([aria-expanded]), [role=button]:not([aria-haspopup]):not([aria-expanded])';
const LIVE = '[aria-live]:not([aria-live=off]), [role=status], [role=alert], [role=log]';
const LIVE_BOXES = 'dialog, [role=dialog], [role=alertdialog], [aria-modal=true], [popover], [role=menu], [role=listbox]';

// ---------- in the page ----------

const LIB = `window.__ic ??= (() => {
  const seen = (e) => { if (!e || !e.isConnected) return false; const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; };
  const marked = (k) => document.querySelector('[data-ic="' + k + '"]');
  const mark = (e, k) => { document.querySelectorAll('[data-ic="' + k + '"]').forEach((x) => x.removeAttribute('data-ic')); if (e) e.setAttribute('data-ic', k); return !!e; };
  const name = (e) => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().replace(/\\s+/g, ' ').slice(0, 40);
  // An overlay counts only when it appeared after the trigger was taken (a page may show menus or
  // tooltips as fixed demos); the one the trigger names (aria-controls, aria-describedby) first.
  let before = new Set();
  const OVERLAYS = '[role=menu], [role=listbox], [role=tooltip], dialog[open], [role=dialog], [role=alertdialog]';
  const snap = () => { before = new Set([...document.querySelectorAll(OVERLAYS)].filter(seen)); };
  const named = (attr) => { const id = marked('trigger')?.getAttribute(attr) || marked('tip')?.getAttribute(attr); const e = id && document.getElementById(id.split(/\\s+/)[0]); return seen(e) ? e : null; };
  const fresh = (sel, attr) => { const n = attr && named(attr); return (n && n.matches(sel) ? n : null) || [...document.querySelectorAll(sel)].find((e) => seen(e) && !before.has(e)) || null; };
  const popup = () => fresh('[role=menu], [role=listbox]', 'aria-controls');
  const dialog = () => fresh('dialog[open], [role=dialog], [role=alertdialog]', 'aria-controls');
  const tooltip = () => fresh('[role=tooltip]', 'aria-describedby');
  const interactive = (e) => !!e?.closest('a, button, input, select, textarea, label, summary, [role=button], [role=menuitem], [role=tab], [tabindex], [contenteditable=true], [onclick]');
  const quiet = (avoid) => { for (const [fx, fy] of [[0.02, 0.98], [0.98, 0.98], [0.5, 0.98], [0.02, 0.5], [0.98, 0.5], [0.5, 0.5], [0.02, 0.02], [0.98, 0.02]]) {
    const x = Math.round(innerWidth * fx), y = Math.round(innerHeight * fy); const e = document.elementFromPoint(x, y);
    if (e && !interactive(e) && !avoid.some((a) => a && a.contains(e))) return { x, y }; } return null; };
  const ring = (e) => { const s = getComputedStyle(e); return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 ? s.outlineStyle + s.outlineWidth + s.outlineColor : '') + '|' + s.boxShadow; };
  const textField = (e) => e.matches('input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select, [contenteditable=true]');
  const focusables = (root) => [...root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter(seen);
  const byText = (t) => [...document.querySelectorAll('button, a, [role=button], [role=tab], [role=menuitem]')].find((e) => seen(e) && e.textContent.trim() === t);
  // With a modal open (a view's steps opened one), the page behind it is inert: its triggers are
  // tried in the views without a modal, never here, where each "opened no visible dialog" (a test
  // audit, 24 Nov 2026; check-elements.mjs skips the same way).
  const modalOpen = () => [...document.querySelectorAll('dialog[open], [aria-modal="true"]')].some((d) => seen(d) && (d.tagName === 'DIALOG' ? d.matches(':modal') : true));
  const reachable = (e) => seen(e) && !(modalOpen() && !e.closest('dialog:modal, [aria-modal="true"]'));
  const list = (auto, extra) => { const out = [...document.querySelectorAll(auto)].filter(reachable);
    for (const x of extra) { const e = x.click ? byText(x.click) : document.querySelector(x.clickSelector); if (e && reachable(e) && !out.includes(e)) out.push(e); } return out; };
  const take = (auto, extra, i, k) => { const e = list(auto, extra)[i]; if (!e) return null; e.scrollIntoView({ block: 'center' }); mark(e, k); snap(); return { name: name(e), ...box(e) }; };
  return { seen, box, marked, mark, name, popup, dialog, tooltip, quiet, ring, textField, focusables, list, take };
})(); true`;

// Native alert/confirm/prompt/print would block the page and the run: they are answered at once
// (confirm with "cancel", the safe answer). Then it records live regions inserted with their
// message already in them, from the moment it is armed.
const OBSERVER = `window.alert = () => {}; window.confirm = () => false; window.prompt = () => null; window.print = () => {};
window.__icLive = { armed: false, added: [] };
new MutationObserver((recs) => { if (!window.__icLive.armed) return; const SEL = ${JSON.stringify(LIVE)};
  for (const r of recs) for (const n of r.addedNodes) { if (n.nodeType !== 1) continue;
    for (const e of [n, ...n.querySelectorAll(SEL)]) if (e.matches(SEL) && e.textContent.trim()) window.__icLive.added.push((e.getAttribute('role') || 'aria-live') + ': "' + e.textContent.trim().slice(0, 40) + '"'); } })
  .observe(document, { childList: true, subtree: true });`;

const J = JSON.stringify;

// ---------- input, as a person gives it ----------

const MOD = { ctrl: 2, shift: 8 };
const KEYS = { Escape: [27, 'Escape'], Tab: [9, 'Tab'], ArrowDown: [40, 'ArrowDown'], ArrowRight: [39, 'ArrowRight'], F10: [121, 'F10'], Shift: [16, 'ShiftLeft'], '+': [187, 'Equal'] };
const mouse = (c, type, x, y, o = {}) => c.page.S('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...o });

/** The pointer moved to { x, y } and a button pressed there, not released. */
async function down(c, { x, y }, button = 'left') {
  await mouse(c, 'mouseMoved', x, y);
  await mouse(c, 'mousePressed', x, y, { button, buttons: button === 'left' ? 1 : 2, clickCount: 1 });
}

const up = (c, { x, y }, button = 'left') => mouse(c, 'mouseReleased', x, y, { button, buttons: 0, clickCount: 1 });

/** A press and release at one spot, with no wait after it. */
async function tap(c, at, button = 'left') {
  await down(c, at, button);
  await up(c, at, button);
}

async function click(c, at, button = 'left') {
  await tap(c, at, button);
  await c.page.wait(c.cfg.settle);
}

const wheel = (c, { x, y }, deltaY, modifiers = 0) => mouse(c, 'mouseWheel', x, y, { deltaX: 0, deltaY, modifiers });

async function press(c, key, modifiers = 0) {
  const [vk, code] = KEYS[key];
  const text = key.length === 1 ? key : undefined;
  await c.page.S('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, modifiers, text });
  await c.page.S('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers });
  await c.page.wait(c.cfg.settle);
}

// ---------- shared steps ----------

const ev = async (c, expr) => { await c.page.js(LIB); return c.page.js(expr); };
const say = (c, tier, tag, text) => { c.out.tried.add(tag); c.out[tier].push(`${c.view.name}  [${tag}]  ${text}`); };
const tried = (c, tag) => { c.out.tried.add(tag); c.out.checks++; };
const skip = (c, tag, why) => { if (!c.out.skipped.has(tag)) c.out.skipped.set(tag, why); };
const skipAll = (c, tags, why) => { for (const tag of tags) skip(c, tag, why); };

async function fresh(c, size = c.cfg.size) {
  await open(c.page, c.cfg, c.view, size);
  await c.page.js(LIB);
  await c.page.js('window.__icLive && (window.__icLive.armed = false, window.__icLive.added = []), true');
}

/** A fresh view with the i-th trigger clicked; null when there is no i-th trigger. */
async function openNth(c, auto, extra, i, size) {
  await fresh(c, size);
  const t = await ev(c, `__ic.take(${J(auto)}, ${J(extra)}, ${i}, 'trigger')`);
  if (t) await click(c, { x: t.cx, y: t.cy });
  return t;
}

/** openNth, then what `state` reads of the overlay it opened: { t, s }, or null with no i-th trigger. */
async function openWith(c, auto, state, extra, i, size) {
  const t = await openNth(c, auto, extra, i, size);
  return t && { t, s: await ev(c, state) };
}

const count = async (c, auto, extra = []) => {
  await fresh(c);
  return Math.min(c.cfg.triggers, await ev(c, `__ic.list(${J(auto)}, ${J(extra)}).length`));
};
const gone = (k) => `!__ic.seen(__ic.marked(${J(k)}))`;
const moved = (a, b) => ['x', 'y', 'w', 'h'].some((k) => Math.abs(a[k] - b[k]) > 0.5);
const FOCUS_BACK = `document.activeElement === __ic.marked('trigger')`;
/** The marked element focused by script: true when focus landed in it. */
const focusMarked = (k) => `(() => { const e = __ic.marked(${J(k)}); e.focus(); return e.contains(document.activeElement); })()`;
/** The i-th match taken as `k`, with a quiet spot away from it to rest the pointer on. */
const takeWithRest = (sel, i, k) => `(() => { const b = __ic.take(${J(sel)}, [], ${i}, ${J(k)}); return b && { ...b, rest: __ic.quiet([__ic.marked(${J(k)})]) }; })()`;

// ---------- menus ----------

const MENU_STATE = `(() => { const p = __ic.popup(); if (!p) return null; __ic.mark(p, 'popup');
  // Layout height (offsetHeight), not the drawn box: a menu that opens with a scale reads short mid-animation (7 Dec 2026).
  const rows = [...p.querySelectorAll('[role^=menuitem], [role=option]')].filter(__ic.seen).map((e) => Math.round(e.offsetHeight ?? e.getBoundingClientRect().height));
  return { ...__ic.box(p), rows, vw: innerWidth, vh: innerHeight }; })()`;

/** Esc also puts focus back on the trigger. */
async function escFocusBack(c, t) {
  if (!(await ev(c, FOCUS_BACK))) say(c, 'problems', 'menu', `"${t.name}": after Esc, focus does not return to the trigger`);
}

// Each way to close a menu; `spot`: it acts on a quiet spot outside the menu, so needs one.
const CLOSERS = [
  { tag: 'menu', how: 'Esc', act: (c) => press(c, 'Escape'), after: escFocusBack },
  { tag: 'menu', how: 'Tab', act: (c) => press(c, 'Tab') },
  { tag: 'menu', how: 'an outside pointerdown', act: (c, q) => click(c, q), spot: true },
  { tag: 'menu-wheel', how: 'the wheel', act: async (c, q) => { await wheel(c, q, 120); await c.page.wait(c.cfg.settle); }, spot: true },
];

function clampProblem(m) {
  const off = [m.x < 4 && 'left', m.y < 4 && 'top', m.x + m.w > m.vw - 4 && 'right', m.y + m.h > m.vh - 4 && 'bottom'].filter(Boolean);
  return off.length ? `the menu crosses the window's ${off.join(' and ')} edge (4px margin) at ${m.vw}px` : '';
}

async function menuAt(c, i, extra) {
  const o = await openWith(c, MENU_TRIGGERS, MENU_STATE, extra, i);
  if (!o) return;
  const { t, s: m } = o;
  if (!m) { say(c, 'judge', 'menu', `"${t.name}" opened no visible role=menu or role=listbox`); return; }
  tried(c, 'menu');
  tried(c, 'menu-rows');
  const off = m.rows.filter((h) => h < 32 || h > 36);
  if (off.length) say(c, 'problems', 'menu-rows', `"${t.name}": rows of ${[...new Set(off)].join(', ')}px (32–36px)`);
  tried(c, 'menu-clamp');
  if (clampProblem(m)) say(c, 'problems', 'menu-clamp', `"${t.name}": ${clampProblem(m)}`);
  await press(c, 'ArrowDown');
  if (!(await ev(c, `(() => { const p = __ic.marked('popup'); const a = document.activeElement; return !!(p && (p.contains(a) || (a && a.getAttribute('aria-activedescendant')))); })()`))) {
    say(c, 'problems', 'menu', `"${t.name}": ArrowDown does not move into the menu`);
  }
  for (const closer of CLOSERS) await menuCloses(c, i, extra, closer);
  await menuNarrow(c, i, extra);
}

async function menuCloses(c, i, extra, { tag, how, act, spot, after }) {
  const o = await openWith(c, MENU_TRIGGERS, MENU_STATE, extra, i);
  if (!o?.s) return;
  const q = await ev(c, `__ic.quiet([__ic.marked('trigger'), __ic.marked('popup')])`);
  if (spot && !q) { skip(c, tag, 'no quiet spot outside the menu to press or wheel on'); return; }
  await act(c, q);
  tried(c, tag);
  if (!(await ev(c, gone('popup')))) { say(c, 'problems', tag, `"${o.t.name}": ${how} leaves the menu open`); return; }
  if (after) await after(c, o.t);
}

async function menuNarrow(c, i, extra) {
  const o = await openWith(c, MENU_TRIGGERS, MENU_STATE, extra, i, c.cfg.narrow);
  if (o?.s && clampProblem(o.s)) say(c, 'problems', 'menu-clamp', `"${o.t.name}": ${clampProblem(o.s)}`);
}

async function menus(c) {
  const extra = c.view.menus ?? [];
  const n = await count(c, MENU_TRIGGERS, extra);
  if (!n) { skipAll(c, ['menu', 'menu-rows', 'menu-wheel', 'menu-clamp'], 'no menu trigger (aria-haspopup) on any view'); return; }
  for (let i = 0; i < n; i++) await menuAt(c, i, extra);
}

// ---------- dialogs ----------

const DIALOG_STATE = `(() => { const d = __ic.dialog(); if (!d) return null; __ic.mark(d, 'dialog');
  const label = d.getAttribute('aria-label') || (d.getAttribute('aria-labelledby') || '').split(/\\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').trim();
  const db = __ic.box(d), tb = __ic.box(__ic.marked('trigger'));
  const gap = Math.max(0, db.x - (tb.x + tb.w), tb.x - (db.x + db.w)) + Math.max(0, db.y - (tb.y + tb.h), tb.y - (db.y + db.h));
  return { label, modal: d.matches(':modal') || d.getAttribute('aria-modal') === 'true', anchored: gap <= 24, n: __ic.focusables(d).length }; })()`;

/** Esc closes the open dialog or popover (`open`: the problem when it stays), and focus goes back
 *  to its trigger (`what`: the thing that closed). */
async function escCloses(c, t, open, what) {
  await press(c, 'Escape');
  if (!(await ev(c, gone('dialog')))) say(c, 'problems', 'dialog', `"${t.name}": ${open}`);
  else if (!(await ev(c, FOCUS_BACK))) say(c, 'problems', 'dialog', `"${t.name}": focus does not return to "${t.name}" after ${what} closes`);
}

/** A modal dialog is modal and has a name. */
function dialogFaults(c, t, d) {
  if (!d.modal) say(c, 'problems', 'dialog', `"${t.name}": the dialog is not modal (native showModal() or aria-modal="true")`);
  if (!d.label) say(c, 'problems', 'dialog', `"${t.name}": the dialog has no name (aria-labelledby or aria-label)`);
}

/** Tab through every focusable in the dialog and two more: focus must stay inside. */
async function tabTrap(c, t, n) {
  for (let k = 0; k < n + 2; k++) {
    await press(c, 'Tab');
    if (!(await ev(c, `!!__ic.marked('dialog')?.contains(document.activeElement)`))) { say(c, 'problems', 'dialog', `"${t.name}": Tab leaves the dialog`); return; }
  }
}

async function dialogAt(c, i, extra) {
  const o = await openWith(c, DIALOG_TRIGGERS, DIALOG_STATE, extra, i);
  if (!o) return;
  const { t, s: d } = o;
  if (!d) { say(c, 'judge', 'dialog', `"${t.name}" opened no visible dialog`); return; }
  tried(c, 'dialog');
  // A non-modal role=dialog beside its trigger is a popover: it closes on Esc with focus back on
  // the trigger, and keeps no trap, name or layout rule of a dialog.
  if (!d.modal && d.anchored) { await escCloses(c, t, 'Esc leaves the popover open', 'its popover'); return; }
  dialogFaults(c, t, d);
  await tabTrap(c, t, d.n);
  await escCloses(c, t, 'Esc does not close the dialog', 'the dialog');
  await dialogLayout(c, i, extra);
}

const DIALOG_LAYOUT = `(() => { const d = __ic.marked('dialog'); const db = __ic.box(d);
  const scrolls = [d, ...d.querySelectorAll('*')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1).length;
  const closer = [...d.querySelectorAll('button, [role=button]')].filter(__ic.seen).find((b) => /^(×|✕|x)$|close|dismiss/i.test(__ic.name(b)));
  const inHeader = !!closer && (closer.closest('header') !== null || __ic.box(closer).y - db.y < Math.max(64, db.h * 0.25));
  const tabs = [...d.querySelectorAll('[role=tab]')].filter(__ic.seen).map((e, k) => { __ic.mark(e, 'tab' + k); return k; });
  // The header (the close button's) and the footer (a footer or actions row, else the submit
  // button's row) stay put: neither sits inside a scroll area of the dialog's body, nor in a dialog
  // that scrolls as a whole. A footer inside the scrolling body passed (a test audit, 24 Nov 2026).
  const scroller = (e) => { for (let x = e?.parentElement; x && d.contains(x); x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowY)) return x; return null; };
  const moves = (e) => { const s = e && scroller(e); return !!s && (s !== d || d.scrollHeight > d.clientHeight + 1); };
  const foot = [d.querySelector('footer'), ...d.querySelectorAll('[class*="foot"], [class*="actions"]')].find((e) => e && __ic.seen(e))
    || [...d.querySelectorAll('button[type=submit], input[type=submit], form button:not([type])')].find(__ic.seen)?.parentElement || null;
  const head = closer ? closer.closest('header') || closer.parentElement : null;
  return { scrolls, closer: !!closer, inHeader, tabs, h: db.h, headMoves: moves(head), footMoves: moves(foot) }; })()`;

async function dialogLayout(c, i, extra) {
  const o = await openWith(c, DIALOG_TRIGGERS, DIALOG_STATE, extra, i);
  if (!o?.s) return;
  const { t } = o;
  const l = await ev(c, DIALOG_LAYOUT);
  tried(c, 'dialog-scroll');
  if (l.scrolls > 1) say(c, 'problems', 'dialog-scroll', `"${t.name}": ${l.scrolls} scroll areas in one dialog`);
  if (!l.inHeader) say(c, 'problems', 'dialog-scroll', `"${t.name}": ${l.closer ? 'the close button is not in the header' : 'no close button'}`);
  if (l.headMoves) say(c, 'problems', 'dialog-scroll', `"${t.name}": the header scrolls with the body (it sits inside the scroll area); keep it outside`);
  if (l.footMoves) say(c, 'problems', 'dialog-scroll', `"${t.name}": the footer actions scroll with the body (they sit inside the scroll area); keep them outside`);
  await tabHeights(c, t, l.tabs);
}

/** Each tab of the open dialog clicked in turn: the dialog keeps one height. */
async function tabHeights(c, t, tabs) {
  const heights = [];
  for (const k of tabs) {
    const b = await ev(c, `__ic.box(__ic.marked('tab${k}'))`);
    await click(c, { x: b.cx, y: b.cy });
    heights.push(Math.round(await ev(c, `__ic.box(__ic.marked('dialog')).h`)));
  }
  if (heights.length && Math.max(...heights) - Math.min(...heights) > 1) say(c, 'problems', 'dialog-scroll', `"${t.name}": the height changes across tabs (${heights.join(', ')}px)`);
}

async function dialogs(c) {
  const extra = c.view.dialogs ?? [];
  const n = await count(c, DIALOG_TRIGGERS, extra);
  if (!n) { skipAll(c, ['dialog', 'dialog-scroll'], 'no dialog trigger (aria-haspopup="dialog" or a view\'s "dialogs")'); return; }
  for (let i = 0; i < n; i++) await dialogAt(c, i, extra);
}

// ---------- tooltips ----------

async function tooltipAt(c, i) {
  const t = await ev(c, takeWithRest(TIP_HOSTS, i, 'tip'));
  if (!t || !t.rest) return false;
  await mouse(c, 'mouseMoved', t.rest.x, t.rest.y);
  await c.page.wait(700);
  await mouse(c, 'mouseMoved', t.cx, t.cy);
  await c.page.wait(60);
  const early = await ev(c, '!!__ic.tooltip()');
  await c.page.wait(1100);
  const shown = await ev(c, '!!__ic.tooltip()');
  await mouse(c, 'mouseMoved', t.rest.x, t.rest.y);
  if (!early && !shown) { await c.page.wait(300); return false; }
  tried(c, 'tooltip-timing');
  if (early) say(c, 'problems', 'tooltip-timing', `"${t.name}": the tooltip shows at once on the first hover (an entry delay of 500–800ms)`);
  await c.page.wait(600);
  if (await ev(c, '!!__ic.tooltip()')) say(c, 'problems', 'tooltip-timing', `"${t.name}": the tooltip is still shown 600ms after the pointer left`);
  await press(c, 'Shift');
  await ev(c, `__ic.marked('tip').focus(), true`);
  await c.page.wait(100);
  if (!(await ev(c, '!!__ic.tooltip()'))) say(c, 'problems', 'tooltip-timing', `"${t.name}": keyboard focus does not show the tooltip at once`);
  await ev(c, 'document.activeElement?.blur(), true');
  return true;
}

async function tooltips(c) {
  await fresh(c);
  const n = Math.min(8, await ev(c, `__ic.list(${J(TIP_HOSTS)}, []).length`));
  let found = 0;
  for (let i = 0; i < n && found < c.cfg.triggers; i++) if (await tooltipAt(c, i)) found++;
  if (!found) skip(c, 'tooltip-timing', 'no control showed a role=tooltip on hover');
}

// ---------- focus, live regions, press ----------

// The ring of the focused control, kept before a key is pressed (text fields always show theirs).
const RING_SEEN = `(() => { const a = document.activeElement; window.__icRing = a && a !== document.body && !__ic.textField(a) ? __ic.ring(a) : null; return true; })()`;
// The focused control when it shows a ring (its look with focus against without); `before` says the
// ring was already there when RING_SEEN looked.
const RING_AFTER = `(() => { const a = document.activeElement; if (!a || a === document.body || __ic.textField(a)) return null;
  const on = __ic.ring(a); a.blur(); const off = __ic.ring(a); return on !== off ? { name: __ic.name(a), before: window.__icRing === on } : null; })()`;
const RING_RULE = 'only keyboard navigation shows one: record the last input and hide the ring after a press, docs/17 §8';

// A browser's :focus-visible is not enough: after a click it turns the ring on for any key, a
// modifier alone included, and for a focus a script sets before anything was pressed (measured
// 26 Nov 2026). So the ring is read at load, and after a click followed by Shift alone.
async function pointerFocus(c) {
  await fresh(c);
  const early = await ev(c, RING_AFTER);
  if (early) { tried(c, 'pointer-focus-ring'); say(c, 'problems', 'pointer-focus-ring', `at load, before any key or click, "${early.name}" shows a focus ring (${RING_RULE})`); }
  const n = await count(c, OPENERS);
  if (!n) { if (!early) skip(c, 'pointer-focus-ring', 'no menu, dialog or tab trigger to click'); return; }
  for (let i = 0; i < n; i++) {
    const t = await openNth(c, OPENERS, [], i);
    if (!t) continue;
    tried(c, 'pointer-focus-ring');
    await ev(c, RING_SEEN);
    await press(c, 'Shift');
    const ring = await ev(c, RING_AFTER);
    if (ring) say(c, 'problems', 'pointer-focus-ring', `after a click on "${t.name}"${ring.before ? '' : ' and then the Shift key alone'}, "${ring.name}" shows a focus ring (${RING_RULE})`);
  }
}

async function liveRegions(c) {
  await fresh(c);
  // Each region with the overlay it sits in (a dialog, menu or popover, or itself): a region that
  // leaves because its overlay closed or unmounted (a view that starts with a dialog open, or an
  // opener that Esc closes again) is not a removed region.
  const n = Math.min(c.cfg.triggers + 1, await ev(c, `(() => { window.__icInit = [...document.querySelectorAll(${J(LIVE)})].map((e) => [e, e.closest(${J(LIVE_BOXES)})]); window.__icLive.armed = true; return __ic.list(${J(OPENERS)}, []).length; })()`));
  for (let i = 0; i < n; i++) {
    const t = await ev(c, `__ic.take(${J(OPENERS)}, [], ${i}, 'trigger')`);
    if (!t) continue;
    await click(c, { x: t.cx, y: t.cy });
    await press(c, 'Escape');
  }
  const r = await ev(c, `({ initial: window.__icInit.length, removed: window.__icInit.filter(([e, box]) => !e.isConnected && !(box && (!box.isConnected || !__ic.seen(box)))).length, added: window.__icLive.added })`);
  if (!r.initial && !r.added.length) { skip(c, 'live-regions', 'no live region (role=status, role=alert, aria-live) on any view'); return; }
  tried(c, 'live-regions');
  if (r.removed) say(c, 'problems', 'live-regions', `${r.removed} live region(s) present at load were removed after opening menus and dialogs (mount them once and keep them)`);
  for (const a of r.added) say(c, 'problems', 'live-regions', `a live region was inserted already holding its message, so it is not announced: ${a}`);
}

// Layout is the box before transforms (offset*); the drawn box includes them. Neighbours in the
// flow only: a tooltip or popover that appears on hover is not layout moving.
const PRESS_STATE = `(() => { const e = __ic.marked('press');
  const layout = (x) => ({ x: x.offsetLeft, y: x.offsetTop, w: x.offsetWidth, h: x.offsetHeight });
  const flow = (x) => x && __ic.seen(x) && !/absolute|fixed/.test(getComputedStyle(x).position) && x.getAttribute('role') !== 'tooltip';
  const near = [e.previousElementSibling, e.nextElementSibling, e.parentElement].map((x) => (flow(x) ? layout(x) : null));
  return { self: __ic.box(e), layout: layout(e), near }; })()`;

/** What a press did beyond paint: a layout change, or a transform past the 1px nudge or the
 *  scale(.98) the elements allow (docs/20 Button; docs/19 §7). */
function pressFault(b, d) {
  if (moved(b.layout, d.layout)) return `changes its layout box (${b.layout.w}×${b.layout.h} → ${d.layout.w}×${d.layout.h})`;
  const shift = Math.max(Math.abs(d.self.cx - b.self.cx), Math.abs(d.self.cy - b.self.cy));
  const scale = Math.min(d.self.w / b.self.w, d.self.h / b.self.h);
  if (shift > 1.5 || scale < 0.97 || scale > 1.03) return `moves or scales its hit area (${shift.toFixed(1)}px, ×${scale.toFixed(2)}; at most a 1px nudge or scale(.98))`;
  return b.near.some((n, k) => n && d.near[k] && moved(n, d.near[k])) ? 'moves the layout around it' : '';
}

async function pressAt(c, i) {
  const t = await ev(c, takeWithRest(PRESSABLE, i, 'press'));
  if (!t || !t.rest) return;
  const before = await ev(c, PRESS_STATE);
  await down(c, { x: t.cx, y: t.cy });
  await c.page.wait(200);
  const during = await ev(c, PRESS_STATE);
  await mouse(c, 'mouseMoved', t.rest.x, t.rest.y, { buttons: 1 });
  await up(c, t.rest);
  tried(c, 'press-paint');
  const fault = pressFault(before, during);
  if (fault) say(c, 'problems', 'press-paint', `pressing "${t.name}" ${fault}; press feedback only paints`);
}

async function pressPaint(c) {
  await fresh(c);
  const n = Math.min(10, await ev(c, `__ic.list(${J(PRESSABLE)}, []).length`));
  if (!n) { skip(c, 'press-paint', 'no button to press'); return; }
  for (let i = 0; i < n; i++) await pressAt(c, i);
}

const LONG_STATE = `(() => {
  const tall = [...document.querySelectorAll('table')].filter((t) => __ic.seen(t) && t.tHead && t.getBoundingClientRect().height > innerHeight);
  const loose = tall.filter((t) => { const th = t.tHead.querySelector('th, td'); return ![th, th?.parentElement, t.tHead].some((e) => e && getComputedStyle(e).position === 'sticky'); }).length;
  const wide = [...document.querySelectorAll('p')].filter((p) => __ic.seen(p) && p.textContent.trim().length > 280).map((p) => {
    const lh = parseFloat(getComputedStyle(p).lineHeight) || parseFloat(getComputedStyle(p).fontSize) * 1.4; const lines = Math.max(1, Math.round(p.getBoundingClientRect().height / lh));
    return Math.round(p.textContent.trim().length / lines); }).filter((n) => n > 90);
  return { tall: tall.length, loose, wide }; })()`;

async function longContent(c) {
  await fresh(c);
  const l = await ev(c, LONG_STATE);
  if (!l.tall && !l.wide.length) { skip(c, 'long-content', 'no table taller than the window and no long prose'); return; }
  tried(c, 'long-content');
  if (l.loose) say(c, 'problems', 'long-content', `${l.loose} table(s) taller than the window whose header does not stick`);
  for (const n of l.wide) say(c, 'judge', 'long-content', `a prose line runs about ${n} characters (60–75ch)`);
}

// ---------- drag, zoom, context menus (named in the config) ----------

const markSel = (sel, k) => `(() => { const e = document.querySelector(${J(sel)}); if (!e || !__ic.seen(e)) return null; e.scrollIntoView({ block: 'center' }); __ic.mark(e, ${J(k)}); return { ...__ic.box(e), cursor: getComputedStyle(e).cursor }; })()`;
const CURSORS = `[__ic.marked('drag'), document.body, document.documentElement].map((e) => getComputedStyle(e).cursor).join(' ')`;

async function dragPointer(c, sel) {
  const a = await ev(c, markSel(sel, 'drag'));
  if (!a) { say(c, 'judge', 'drag-threshold', `"${sel}" is not on the view`); return; }
  tried(c, 'drag-cursor');
  if (!/grab|move/.test(a.cursor)) say(c, 'problems', 'drag-cursor', `"${sel}" shows "${a.cursor}" at rest (grab, or move for a selected object)`);
  const step = (dx) => mouse(c, 'mouseMoved', a.cx + dx, a.cy, { button: 'left', buttons: 1 });
  await down(c, { x: a.cx, y: a.cy });
  await step(2);
  await c.page.wait(60);
  tried(c, 'drag-threshold');
  if (moved(a, await ev(c, `__ic.box(__ic.marked('drag'))`))) say(c, 'problems', 'drag-threshold', `"${sel}" moved after 2px (a drag starts after 4px)`);
  for (const dx of [6, 10, 14]) await step(dx);
  await c.page.wait(60);
  const after = await ev(c, `__ic.box(__ic.marked('drag'))`);
  const cursor = await ev(c, CURSORS);
  await up(c, { x: a.cx + 14, y: a.cy });
  if (!moved(a, after)) say(c, 'judge', 'drag-threshold', `"${sel}" did not move after 14px: is it draggable on this view?`);
  else if (!/grabbing/.test(cursor)) say(c, 'problems', 'drag-cursor', `"${sel}": no grabbing cursor while dragging (${cursor})`);
}

const MOVE_BUTTONS = `[...document.querySelectorAll('button, [role=button]')].some((b) => __ic.seen(b) && /\\b(move|up|down|left|right|reorder|earlier|later)\\b/i.test(__ic.name(b)))`;

async function dragKeys(c, sel) {
  await fresh(c);
  const a = await ev(c, markSel(sel, 'drag'));
  if (!a) return;
  tried(c, 'drag-keyboard');
  const focused = await ev(c, focusMarked('drag'));
  if (!focused) {
    if (!(await ev(c, MOVE_BUTTONS))) say(c, 'problems', 'drag-keyboard', `"${sel}" takes no focus and the view has no move buttons: the drag has no keyboard or button path`);
    return;
  }
  await press(c, 'ArrowRight');
  if (!moved(a, await ev(c, `__ic.box(__ic.marked('drag'))`))) say(c, 'judge', 'drag-keyboard', `"${sel}" takes focus but ArrowRight does not move it: check its keyboard path`);
}

async function drags(c) {
  const list = c.view.drag ?? [];
  for (const sel of list) { await fresh(c); await dragPointer(c, sel); await dragKeys(c, sel); }
  if (!list.length) skipAll(c, ['drag-threshold', 'drag-cursor', 'drag-keyboard'], 'no view lists "drag" selectors in design-check.json');
}

const contentBox = (z) => `__ic.box(document.querySelector(${J(z.content)}))`;
const width = (z) => `${contentBox(z)}.w`;

async function wheelMany(c, at, n, deltaY, modifiers) {
  for (let k = 0; k < n; k++) await wheel(c, at, deltaY, modifiers);
  await c.page.wait(c.cfg.settle);
}

async function zoomLimits(c, z, at, w0) {
  await wheelMany(c, at, 80, -120, MOD.ctrl);
  const inA = await ev(c, width(z));
  await wheelMany(c, at, 5, -120, MOD.ctrl);
  const inB = await ev(c, width(z));
  await wheelMany(c, at, 200, 120, MOD.ctrl);
  const outA = await ev(c, width(z));
  await wheelMany(c, at, 5, 120, MOD.ctrl);
  const outB = await ev(c, width(z));
  tried(c, 'zoom-clamp');
  if (inB > inA * 1.001 || outB < outA * 0.999) say(c, 'problems', 'zoom-clamp', `Ctrl + wheel zooms ${inB > inA * 1.001 ? 'in' : 'out'} without a limit`);
  else if (inA / w0 > 25 || w0 / outA > 12) say(c, 'problems', 'zoom-clamp', `the zoom runs ×${(outA / w0).toFixed(2)}–×${(inA / w0).toFixed(1)}, past the widest range the rule allows (0.1–20)`);
}

/** Shift + wheel over the surface pans the content sideways and keeps its size. */
async function wheelPan(c, z, at, b0) {
  await wheel(c, at, 120, MOD.shift);
  await c.page.wait(c.cfg.settle);
  const b1 = await ev(c, contentBox(z));
  tried(c, 'wheel-pan');
  if (Math.abs(b1.w - b0.w) > 0.5) say(c, 'problems', 'wheel-pan', 'Shift + wheel zooms; it pans sideways');
  else if (Math.abs(b1.x - b0.x) < 0.5) say(c, 'judge', 'wheel-pan', 'Shift + wheel does not pan sideways');
}

/** "+" on the focused surface steps the zoom ×1.2. */
async function plusStep(c, z, w0) {
  await fresh(c);
  await ev(c, `(${markSel(z.selector, 'zoom')}, __ic.marked('zoom').focus(), true)`);
  await press(c, '+');
  const r = (await ev(c, width(z))) / w0;
  if (Math.abs(r - 1) < 0.01) say(c, 'problems', 'zoom-clamp', '"+" does not zoom (it steps ×1.2)');
  else if (r < 1.1 || r > 1.3) say(c, 'problems', 'zoom-clamp', `"+" steps ×${r.toFixed(2)} (the rule is ×1.2)`);
}

async function zoom(c) {
  const z = c.view.zoom;
  if (!z) { skipAll(c, ['wheel-pan', 'zoom-clamp'], 'no view has a "zoom" { selector, content } in design-check.json'); return; }
  await fresh(c);
  const a = await ev(c, markSel(z.selector, 'zoom'));
  if (!a) { say(c, 'judge', 'zoom-clamp', `"${z.selector}" is not on the view`); return; }
  const at = { x: a.cx, y: a.cy };
  const b0 = await ev(c, contentBox(z));
  await wheelPan(c, z, at, b0);
  await fresh(c);
  await ev(c, markSel(z.selector, 'zoom'));
  await zoomLimits(c, z, at, b0.w);
  await plusStep(c, z, b0.w);
}

async function contextAt(c, sel) {
  await fresh(c);
  const a = await ev(c, markSel(sel, 'ctx'));
  if (!a) { say(c, 'judge', 'context-menu', `"${sel}" is not on the view`); return; }
  await click(c, { x: a.cx, y: a.cy }, 'right');
  tried(c, 'context-menu');
  if (!(await ev(c, '!!__ic.popup()'))) say(c, 'problems', 'context-menu', `right-click on "${sel}" opens no menu of the app's own (role=menu)`);
  await fresh(c);
  const focused = await ev(c, `(${markSel(sel, 'ctx')}, ${focusMarked('ctx')})`);
  tried(c, 'context-key');
  if (!focused) { say(c, 'problems', 'context-key', `"${sel}" takes no focus, so Shift+F10 cannot open its menu`); return; }
  await press(c, 'F10', MOD.shift);
  if (!(await ev(c, '!!__ic.popup()'))) say(c, 'problems', 'context-key', `Shift+F10 on "${sel}" opens no menu`);
}

async function contextMenus(c) {
  const list = c.view.contextMenu ?? [];
  for (const sel of list) await contextAt(c, sel);
  if (!list.length) skipAll(c, ['context-menu', 'context-key'], 'no view lists "contextMenu" selectors in design-check.json');
}

// ---------- lazy panels, highlights ----------

// A tab or a disclosure not yet open, and the panel it shows: blank (no text, nothing drawn, no
// busy state) before its content arrives is a blank wait (rules/code.md, docs/08 §8).
const PANEL_TRIGGERS = '[role=tab]:not([aria-selected=true]), [aria-expanded=false][aria-controls]:not([aria-haspopup])';
const PANEL_STATE = `(() => { const t = __ic.marked('trigger'); const id = t && t.getAttribute('aria-controls');
  let p = id ? document.getElementById(id.split(/\s+/)[0]) : null;
  if (!p && t && t.getAttribute('role') === 'tab') p = [...document.querySelectorAll('[role=tabpanel]')].find(__ic.seen);
  // Shown, even when empty and so of no height: a blank panel is what this looks for.
  if (!p || !p.checkVisibility({ visibilityProperty: true })) return null;
  const busy = !!p.closest('[aria-busy=true]') || !!p.querySelector('[aria-busy=true], [role=progressbar], [role=status], [class*=skeleton], [class*=spinner], [class*=loading]');
  const filled = p.innerText.trim().length > 0 || !!p.querySelector('img, svg, canvas, video, input, select, textarea, button');
  return { blank: !busy && !filled, filled }; })()`;

/** The panel read every 50ms for up to 1.5s, until it fills: how many reads found it blank,
 *  whether it filled, and whether a panel showed at all. */
async function watchPanel(c) {
  const w = { blank: 0, filled: false, seen: false };
  for (let k = 0; k < 30 && !w.filled; k++) {
    const s = await ev(c, PANEL_STATE);
    if (s) { w.seen = true; w.filled = s.filled; w.blank += s.blank ? 1 : 0; }
    if (!w.filled) await c.page.wait(50);
  }
  return w;
}

async function lazyAt(c, i) {
  await fresh(c);
  const t = await ev(c, `__ic.take(${J(PANEL_TRIGGERS)}, [], ${i}, 'trigger')`);
  if (!t) return;
  await tap(c, { x: t.cx, y: t.cy });
  const w = await watchPanel(c);
  if (!w.seen) return;
  tried(c, 'lazy-loading');
  if (w.blank && w.filled) say(c, 'problems', 'lazy-loading', `"${t.name}" shows an empty panel for about ${w.blank * 50}ms before its content (show a loading state)`);
}

async function lazyPanels(c) {
  const n = await count(c, PANEL_TRIGGERS);
  if (!n) { skip(c, 'lazy-loading', 'no closed tab or disclosure (aria-expanded="false" with aria-controls) to open'); return; }
  for (let i = 0; i < n; i++) await lazyAt(c, i);
}

// A search highlights some items; every other item still shown must answer the pointer
// (rules/interaction.md, docs/07 §5). The view's "highlight" names the input, the items and the
// query; else the first search box and the list items, with the first item's first word.
const ITEMS = '[role=option], [role=treeitem], [role=row], [role=listitem], [role=gridcell], li';
const HIGHLIGHT_START = (h) => `(() => { const input = document.querySelector(${J(h.input || 'input[type=search], [role=searchbox]')});
  const items = [...document.querySelectorAll(${J(h.items || ITEMS)})].filter(__ic.seen);
  if (!input || !__ic.seen(input) || items.length < 2) return null;
  input.scrollIntoView({ block: 'center' }); __ic.mark(input, 'find');
  return { ...__ic.box(input), query: ${J(h.query || '')} || items[0].textContent.trim().split(/\s+/)[0] }; })()`;
const OUTSIDE = (h) => `(() => { const q = window.__icQuery.toLowerCase();
  return [...document.querySelectorAll(${J(h.items || ITEMS)})].filter((e) => __ic.seen(e) && !e.textContent.toLowerCase().includes(q)).slice(0, 4)
    .map((e, i) => { __ic.mark(e, 'out' + i); return { i, name: __ic.name(e) }; }); })()`;
// Scrolled into view and measured just before the pointer goes there: an earlier scroll moves it.
const REACH_AT = (i) => `(() => { const e = __ic.marked('out${i}'); if (!e) return null; e.scrollIntoView({ block: 'center' }); return __ic.box(e); })()`;

async function highlights(c) {
  const h = c.view.highlight ?? {};
  await fresh(c);
  const s = await ev(c, HIGHLIGHT_START(h));
  if (!s) { skip(c, 'highlight-reach', 'no search box beside a list (or a view "highlight": { input, items, query })'); return; }
  await click(c, s);
  await c.page.S('Input.insertText', { text: s.query });
  await c.page.wait(400);
  await ev(c, `window.__icQuery = ${J(s.query)}, true`);
  const out = await ev(c, OUTSIDE(h));
  if (!out.length) { skip(c, 'highlight-reach', `searching "${s.query}" left no item outside the result shown (the list is filtered)`); return; }
  tried(c, 'highlight-reach');
  for (const o of out) {
    const b = await ev(c, REACH_AT(o.i));
    if (!b) continue;
    await mouse(c, 'mouseMoved', b.cx, b.cy);
    await c.page.wait(60);
    const hit = await ev(c, `(() => { const e = __ic.marked('out${o.i}'); const at = document.elementFromPoint(${b.cx}, ${b.cy}); return !!e && e.matches(':hover') && !!at && e.contains(at); })()`);
    if (!hit) say(c, 'problems', 'highlight-reach', `while "${s.query}" is highlighted, "${o.name}" outside the result does not answer the pointer`);
  }
}

// ---------- the run ----------

const CHECKS = [menus, dialogs, tooltips, pointerFocus, liveRegions, pressPaint, longContent, drags, zoom, contextMenus, lazyPanels, highlights];

export async function run(page, cfg) {
  await page.S('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVER });
  const out = { problems: [], judge: [], checks: 0, tried: new Set(), skipped: new Map() };
  for (const view of cfg.views) {
    if (view.interaction === false) continue;
    for (const check of CHECKS) {
      const t0 = Date.now();
      await check({ page, cfg, view, out });
      if (cfg.verbose) console.error(`${view.name}: ${check.name} ${Date.now() - t0}ms`);
    }
  }
  return out;
}

/** The rules no view gave anything to try, with the reason. */
export const notChecked = (out) => TAGS.filter((t) => !out.tried.has(t)).map((t) => `[${t}] ${out.skipped.get(t) ?? 'nothing to try'}`);

function parseArgs(argv) {
  const o = { config: '', port: 9561, browser: '', selfTest: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--config') o.config = argv[++i];
    else if (a === '--port') o.port = Number(argv[++i]);
    else if (a === '--browser') o.browser = argv[++i];
    else if (a === '--self-test') o.selfTest = true;
    else if (a === '--verbose') o.verbose = true;
    else { console.error(`Unknown argument: ${a}`); process.exit(2); }
  }
  return o;
}

const SELF_VIEW = (ok) => ({ name: ok ? 'kept' : 'broken', url: interactionPage(ok), ready: '#menuBtn', drag: ['#card'], zoom: { selector: '#board', content: '#content' }, contextMenu: ['#surf'],
  highlight: { input: '#find', items: '#results li', query: 'Alpha' } });

async function selfTest(o) {
  const cfg = { ...DEFAULTS, wait: 150, settle: 150, views: [SELF_VIEW(false), SELF_VIEW(true)] };
  const out = await withBrowser(o, cfg, (page) => run(page, cfg));
  const missed = TAGS.filter((t) => !out.problems.some((p) => p.startsWith('broken') && p.includes(`[${t}]`)));
  const wrong = [...out.problems, ...out.judge].filter((p) => p.startsWith('kept'));
  const good = !missed.length && !wrong.length;
  console.log(good ? `OK: the broken page failed all ${TAGS.length} rules (${TAGS.join(', ')}), and the kept page was clean.`
    : `FAIL: not caught on the broken page: ${missed.join(', ') || 'none'}; wrongly flagged on the kept page: ${wrong.join(' | ') || 'none'}.`);
  process.exit(good ? 0 : 1);
}

function loadConfig(o) {
  if (!o.config) { console.error('Give --config <design-check.json> (or --self-test).'); process.exit(2); }
  const cfg = { ...DEFAULTS, ...JSON.parse(readFileSync(o.config, 'utf8')) };
  if (!cfg.views.some((v) => v.interaction !== false)) { console.error('The config lists no views to try: nothing would be checked.'); process.exit(2); }
  return cfg;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.selfTest) return selfTest(o);
  const cfg = { ...loadConfig(o), verbose: o.verbose };
  const out = await withBrowser(o, cfg, (page) => run(page, cfg));
  const missing = notChecked(out);
  if (missing.length) console.log(`Not checked (${missing.length}):\n${missing.map((l) => '  ' + l).join('\n')}`);
  if (out.judge.length) console.log(`For a person to judge (${out.judge.length}; not failures):\n${out.judge.map((l) => '  ' + l).join('\n')}`);
  if (!out.checks) { console.log('Nothing was tried: an empty run is not a pass.'); process.exit(2); }
  if (out.problems.length) { console.log('Interaction rules broken:\n' + out.problems.join('\n')); process.exit(1); }
  console.log(`OK: ${out.checks} interaction checks over ${cfg.views.length} view(s), none broken.`);
  process.exit(0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(`check-interaction: ${e.message}`); process.exit(2); });
}
