// kit/core.js: what every part of the kit builds on. No dependencies.
// DOM helpers, events with errors kept inside their part, ids, icons, the polite announcer, word
// matching, and start(parts), which sets parts up once per page.

export const G = globalThis;
export const doc = document;
export const $$ = (sel, root = doc) => Array.from(root.querySelectorAll(sel));
export const reduced = () => G.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const partOf = (node, part) => (node && node.closest ? node.closest(`[data-kit~="${part}"]`) : null);
// Disabled: aria-disabled="true" on the node or a group around it (the kit's way, docs/19 §7), or
// the native property a project's own markup may still set.
export const disabled = (n) => n.disabled === true || !!(n.closest && n.closest('[aria-disabled="true"]'));
export const make = (tag, cls) => { const n = doc.createElement(tag); if (cls) n.className = cls; return n; };
let uid = 0;
export const newId = (p) => `kit-${p}-${++uid}`;
export const emit = (target, name, detail) => target.dispatchEvent(new CustomEvent(`kit:${name}`, { bubbles: true, detail }));
const warn = (part, err) => console.warn(`[kit] ${part}:`, err);
const safe = (part, fn) => { try { fn(); } catch (err) { warn(part, err); } };
// Delegated listener whose handler errors stay inside its part.
export const on = (target, type, part, fn, opts) => target.addEventListener(type, (e) => { try { fn(e); } catch (err) { warn(part, err); } }, opts);
export const frame2 = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn));
export const modified = (e) => e.ctrlKey || e.metaKey || e.altKey;
export const typeaheadKey = (e) => e.key.length === 1 && !modified(e); // a printable key, no shortcut
export const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
// The pointer left `el` itself, not just moved into one of its children.
export const leftFor = (e, el) => !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget));
export const lang = () => doc.documentElement.lang || undefined; // Intl formats follow <html lang>

const ICON = {
  x: '<path d="M4 4l8 8M12 4l-8 8"/>',
  info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.5v3.5M8 5h.01"/>',
  ok: '<circle cx="8" cy="8" r="6"/><path d="M5.5 8.2l1.8 1.8 3.2-3.5"/>',
  check: '<path d="M3 8.5l3 3 7-7"/>',
  warn: '<path d="M8 2l6.5 11.5h-13z"/><path d="M8 6.5v3M8 11.5h.01"/>',
  'chev-left': '<path d="M10 4l-4 4 4 4"/>',
  'chev-right': '<path d="M6 4l4 4-4 4"/>',
  'arrow-up': '<path d="M8 13V3M4.5 6.5L8 3l3.5 3.5"/>',
  'chev-down': '<path d="M4 6l4 4 4-4"/>',
  'chev-first': '<path d="M11 4l-4 4 4 4M4.5 4v8"/>',
  'chev-last': '<path d="M5 4l4 4-4 4M11.5 4v8"/>',
  minus: '<path d="M3 8h10"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  more: '<path d="M3.5 8h.01M8 8h.01M12.5 8h.01" stroke-width="2.4"/>',
  eye: '<path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  'eye-off': '<path d="M6.6 3.7A6.6 6.6 0 0 1 8 3.5C12 3.5 14.5 8 14.5 8a12 12 0 0 1-1.7 2.3M9.4 9.5a2 2 0 0 1-2.9-2.8M4.2 4.9C2.5 6.1 1.5 8 1.5 8S4 12.5 8 12.5c1.2 0 2.3-.4 3.2-.9M2 2l12 12"/>',
};
export const svg = (name, cls = 'kit-icon') => `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${ICON[name]}</svg>`;

// ---------- announcer (polite, visually hidden) ----------
let announcer = null;
export function announce(text) {
  if (!announcer) {
    announcer = make('div', 'sr-only'); announcer.setAttribute('role', 'status'); announcer.setAttribute('aria-live', 'polite');
    doc.body.append(announcer);
  }
  announcer.textContent = '';
  setTimeout(() => { announcer.textContent = text; }, 30);
}
// Adds `id` to (or removes it from) the element's aria-describedby, keeping the other ids.
export function describe(el, id, add = true) {
  const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter((x) => x && x !== id);
  if (add) ids.push(id);
  if (ids.length) el.setAttribute('aria-describedby', ids.join(' ')); else el.removeAttribute('aria-describedby');
}
// A select's value; the option marked selected when the value is not reflected yet.
export const selectValue = (sel) => (sel ? sel.value || (sel.querySelector('option[selected]') || {}).value || '' : '');
export const controlled = (trigger) => doc.getElementById(trigger.getAttribute('aria-controls') || trigger.dataset.target || '');

// ---------- text matching shared by the palette, multi-select and table search ----------
export const wordsOf = (q) => String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
export const hasWords = (text, words) => { const t = String(text || '').toLowerCase(); return words.every((w) => t.includes(w)); };
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------- start: a part's listeners once per page, its elements now and when added later ----------
// A part is { name, setup?, init?, afterScan?, needs? }. `setup` adds its document listeners,
// `init(el)` runs for each [data-kit~="name"] element, `afterScan` runs once the elements on the
// page are set up, `needs` lists the parts it builds on. Each step runs in its own try/catch, so
// one failing part leaves the rest working. A part starts once per page, also when the kit is
// loaded twice.
const started = G.__kitParts || (G.__kitParts = new Set());
function withNeeds(parts, out = []) {
  for (const p of parts) {
    if (out.includes(p)) continue;
    withNeeds(p.needs || [], out);
    out.push(p);
  }
  return out;
}
function scan(root, parts) {
  for (const p of parts) {
    if (!p.init) continue;
    const sel = `[data-kit~="${p.name}"]`;
    const nodes = root.matches && root.matches(sel) ? [root] : [];
    if (root.querySelectorAll) nodes.push(...root.querySelectorAll(sel));
    nodes.forEach((n) => safe(p.name, () => p.init(n)));
  }
}
function begin(parts) {
  for (const p of parts) if (p.setup) safe(p.name, p.setup);
  safe('scan', () => scan(doc, parts));
  for (const p of parts) if (p.afterScan) safe(p.name, p.afterScan);
  safe('observer', () => new MutationObserver((records) => {
    for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1) scan(n, parts);
  }).observe(doc.body, { childList: true, subtree: true }));
}
export function start(parts) {
  const fresh = withNeeds(parts).filter((p) => !started.has(p.name));
  if (!fresh.length) return;
  fresh.forEach((p) => started.add(p.name));
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', () => begin(fresh), { once: true }); else begin(fresh);
}
