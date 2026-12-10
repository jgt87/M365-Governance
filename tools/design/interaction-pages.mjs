// The self-test pages of check-interaction.mjs: one page that keeps every interaction rule it
// checks, and one that breaks each of them. Each part sits apart from the others so one check
// cannot pass or fail on another part's behaviour. Invented content only.

const STYLE = (ok) => `
  body { margin: 0; font: 14px/1.5 sans-serif; }
  section { padding: 12px 16px; display: flex; gap: 12px; align-items: center; }
  .right { justify-content: flex-end; }
  .btn { box-sizing: border-box; height: 32px; padding: 0 12px; border: 1px solid #888; background: #fff; font: inherit; }
  .btn:focus { outline: none; }
  .btn:focus-visible { outline: 2px solid #000; }
  ${ok ? ':root[data-modality="pointer"] .btn:focus-visible { outline: none; }' : ''}
  .btn:active { background: #ddd; }
  ${ok ? '' : '.press:active { transform: scale(0.92); }'}
  [role=menu] { position: fixed; margin: 0; padding: 4px; list-style: none; background: #fff; border: 1px solid #888; width: 200px; z-index: 5; }
  [role=menuitem] { box-sizing: border-box; height: ${ok ? 34 : 24}px; display: flex; align-items: center; padding: 0 8px; }
  [role=tooltip] { position: fixed; background: #222; color: #fff; padding: 2px 6px; font-size: 12px; }
  .board { position: relative; width: 300px; height: 160px; overflow: hidden; border: 1px solid #888; }
  .content { position: absolute; left: 0; top: 0; width: 100px; height: 100px; background: #ccc; transform-origin: 0 0; }
  .card { position: relative; width: 120px; height: 40px; background: #eee; border: 1px solid #888; cursor: ${ok ? 'grab' : 'pointer'}; user-select: none; }
  ${ok ? 'body.dragging, body.dragging * { cursor: grabbing !important; }' : ''}
  .surface { width: 200px; height: 60px; background: #f4f4f4; }
  #dlg { box-sizing: border-box; width: 320px; padding: 12px; background: #fff; border: 1px solid #888; }
  ${ok ? '' : '#dlg { position: fixed; top: 45%; left: 45%; z-index: 6; }'}
  #dlg header { display: flex; justify-content: space-between; align-items: center; }
  .scroll { max-height: 80px; overflow: auto; }
  th { background: #fff; ${ok ? 'position: sticky; top: 0;' : ''} }
  .prose { max-width: ${ok ? '65ch' : 'none'}; }
  #results li { padding: 4px 8px; }
  #results li.hit { background: #eee; }
  #results.searching li:not(.hit) { opacity: 0.4; ${ok ? '' : 'pointer-events: none;'} }
  #results li:hover { outline: 1px solid #888; }`;

const LONG = 'Each setting is saved as you change it and applies to the next run of the tool. '.repeat(6);

const DIALOG = (ok) => (ok
  ? `<dialog id="dlg" aria-labelledby="dlgT"><header><h2 id="dlgT">Settings</h2><button class="btn" id="dlgX" aria-label="Close">×</button></header>
     <div class="scroll"><p>${LONG}</p><input aria-label="Name"><p role="alert" id="dlgErr"></p></div><footer><button class="btn" id="dlgDone">Done</button></footer></dialog>`
  : `<div id="dlg" role="dialog" hidden><div class="scroll"><p>${LONG}</p></div><div class="scroll"><p>${LONG}</p><input aria-label="Name"></div>
     <button class="btn" id="dlgX">Close</button></div>`);

const BODY = (ok) => `
<section class="right"><button class="btn" id="menuBtn" aria-haspopup="menu" aria-expanded="false">Options</button></section>
<ul role="menu" id="menu" hidden><li role="menuitem" tabindex="-1">Rename</li><li role="menuitem" tabindex="-1">Duplicate</li><li role="menuitem" tabindex="-1">Archive</li></ul>
<section><button class="btn" id="dlgBtn" aria-haspopup="dialog">Settings</button>${DIALOG(ok)}</section>
<section><button class="btn" id="tipBtn" aria-describedby="tip" aria-label="Bold">B</button><div role="tooltip" id="tip" hidden>Bold (Ctrl+B)</div></section>
<section><div role="status" id="st"></div><button class="btn press" id="pressBtn">Save</button><button class="btn">Next</button></section>
<section><div class="card" id="card" ${ok ? 'tabindex="0"' : ''}>Card</div></section>
<section><div class="board" id="board" tabindex="0"><div class="content" id="content"></div></div></section>
<section><div class="surface" id="surf" ${ok ? 'tabindex="0"' : ''}>Right-click here</div></section>
<section><input type="search" id="find" aria-label="Find"><ul id="results"><li>Alpha report</li><li>Beta notes</li><li>Gamma plan</li></ul></section>
<section><button class="btn" id="moreBtn" aria-expanded="false" aria-controls="more">Details</button><div id="more" hidden></div></section>
<ul role="menu" id="ctx" hidden><li role="menuitem" tabindex="-1">Copy</li><li role="menuitem" tabindex="-1">Paste</li></ul>
<p class="prose">${LONG}</p>
<table><thead><tr><th>Name</th><th>Value</th></tr></thead><tbody>${Array.from({ length: 60 }, (_, i) => `<tr><td>Row ${i + 1}</td><td>${i * 3}</td></tr>`).join('')}</tbody></table>`;

// The ring: both pages draw it on :focus-visible, which a browser also turns on for Shift alone
// after a click. The kept page records the last input and hides the ring after a press; the broken
// one leaves it to the browser.
const MODALITY_JS = `
if (OK) { const root = document.documentElement; root.dataset.modality = 'pointer';
  addEventListener('keydown', (e) => { if (/^(Tab|Arrow|Home|End|Page)/.test(e.key)) root.dataset.modality = 'keyboard'; }, true);
  addEventListener('pointerdown', () => { root.dataset.modality = 'pointer'; }, true); }
`;

// Menus: the kept one clamps to the viewport, moves by arrow keys and closes on Esc (focus back
// to its trigger), Tab, an outside pointerdown and the wheel. The broken one does none of that,
// and swaps the live region for a new one that already holds its message.
const MENU_JS = `
const openMenus = new Set();
function place(menu, x, y) { const w = menu.offsetWidth; menu.style.left = Math.max(4, OK ? Math.min(x, innerWidth - w - 4) : x) + 'px'; menu.style.top = y + 'px'; }
function openMenu(menu, x, y, trigger) { menu.hidden = false; place(menu, x, y); menu.trigger = trigger; openMenus.add(menu); if (trigger) trigger.setAttribute('aria-expanded', 'true');
  if (!OK && menu.id === 'menu') { $('#st')?.remove(); const n = document.createElement('div'); n.setAttribute('role', 'status'); n.textContent = 'Menu opened'; document.body.append(n); } }
function closeMenu(menu, back) { if (menu.hidden) return; menu.hidden = true; openMenus.delete(menu); menu.trigger?.setAttribute('aria-expanded', 'false'); if (back) menu.trigger?.focus(); }
$('#menuBtn').addEventListener('click', () => { const r = $('#menuBtn').getBoundingClientRect(); $('#menu').hidden ? openMenu($('#menu'), r.left, r.bottom + 2, $('#menuBtn')) : closeMenu($('#menu')); });
if (OK) {
  document.addEventListener('keydown', (e) => { for (const m of openMenus) { const items = [...m.children];
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(items.indexOf(document.activeElement) + 1) % items.length].focus(); }
    else if (e.key === 'Escape') closeMenu(m, true); else if (e.key === 'Tab') closeMenu(m, false); } });
  document.addEventListener('pointerdown', (e) => { for (const m of openMenus) if (!m.contains(e.target) && e.target !== m.trigger) closeMenu(m, false); }, true);
  addEventListener('wheel', (e) => { for (const m of openMenus) if (!m.contains(e.target)) closeMenu(m, false); }, { passive: true, capture: true });
}`;

const DIALOG_JS = `
const dlg = $('#dlg');
$('#dlgBtn').addEventListener('click', () => (OK ? dlg.showModal() : (dlg.hidden = false)));
if (OK) {
  // Its own alert unmounts with it, as a component dialog's does: that is not a removed region.
  dlg.addEventListener('close', () => { $('#dlgErr')?.remove(); $('#dlgBtn').focus(); });
  $('#dlgX').addEventListener('click', () => dlg.close());
  dlg.addEventListener('keydown', (e) => { if (e.key !== 'Tab') return; const f = [...dlg.querySelectorAll('button, input')]; const i = f.indexOf(document.activeElement);
    if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } else if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } });
}`;

// Tooltip: the kept one waits 600ms on hover, leaves 150ms after the pointer, and shows at once on
// keyboard focus. The broken one shows at once on hover and never on focus.
const TIP_JS = `
const tipBtn = $('#tipBtn'); const tip = $('#tip'); let tipTimer = 0;
const showTip = () => { const r = tipBtn.getBoundingClientRect(); tip.hidden = false; tip.style.left = r.left + 'px'; tip.style.top = (r.bottom + 4) + 'px'; };
tipBtn.addEventListener('pointerenter', () => { clearTimeout(tipTimer); if (OK) tipTimer = setTimeout(showTip, 600); else showTip(); });
tipBtn.addEventListener('pointerleave', () => { clearTimeout(tipTimer); if (OK) tipTimer = setTimeout(() => (tip.hidden = true), 150); else tip.hidden = true; });
if (OK) { tipBtn.addEventListener('focus', () => { if (tipBtn.matches(':focus-visible')) showTip(); }); tipBtn.addEventListener('blur', () => (tip.hidden = true)); }`;

// Drag: the kept card starts after 4px, shows grab then grabbing, and moves by ArrowRight.
const DRAG_JS = `
const card = $('#card'); let from = null; let dragging = false; let left = 0;
card.addEventListener('pointerdown', (e) => { if (OK && e.button !== 0) return; from = { x: e.clientX, left }; dragging = !OK; });
addEventListener('pointermove', (e) => { if (!from) return; const dx = e.clientX - from.x;
  if (!dragging && Math.abs(dx) >= 4) { dragging = true; document.body.classList.add('dragging'); }
  if (dragging) { left = from.left + dx; card.style.left = left + 'px'; } });
addEventListener('pointerup', () => { from = null; dragging = false; document.body.classList.remove('dragging'); });
if (OK) card.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { left += 1; card.style.left = left + 'px'; } });`;

// Zoom: the kept board zooms on Ctrl + wheel at the cursor, clamped to 0.1–20, pans sideways on
// Shift + wheel, and steps ×1.2 on "+". The broken one zooms on every wheel, unclamped, ×2 on "+".
const ZOOM_JS = `
const board = $('#board'); const content = $('#content'); let s = 1, tx = 0, ty = 0;
const paint = () => { content.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')'; };
const clamp = (v) => (OK ? Math.min(20, Math.max(0.1, v)) : v);
function zoomAt(f, x, y) { const n = clamp(s * f); tx = x - (x - tx) * (n / s); ty = y - (y - ty) * (n / s); s = n; paint(); }
board.addEventListener('wheel', (e) => { e.preventDefault(); const r = board.getBoundingClientRect();
  if (e.ctrlKey || !OK) zoomAt(Math.exp(-e.deltaY / 500), e.clientX - r.left, e.clientY - r.top); // ui-rules: a fixture page for the interaction check, its wheel is synthetic (pixel deltas)
  else if (e.shiftKey) { tx -= e.deltaY; paint(); } else { ty -= e.deltaY; paint(); } }, { passive: false });
board.addEventListener('keydown', (e) => { if (e.key === '+') zoomAt(OK ? 1.2 : 2, 0, 0); });`;

const CONTEXT_JS = `
const surf = $('#surf');
if (OK) {
  surf.addEventListener('contextmenu', (e) => { e.preventDefault(); openMenu($('#ctx'), e.clientX, e.clientY, surf); });
  surf.addEventListener('keydown', (e) => { if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') { e.preventDefault(); const r = surf.getBoundingClientRect(); openMenu($('#ctx'), r.left, r.bottom, surf); } });
}`;

// Search: matching items are highlighted, the others dimmed; the broken page also stops them
// answering the pointer. Disclosure: its content arrives 400ms after it opens; the kept one shows
// a busy state meanwhile, the broken one an empty panel.
const FIND_JS = `
$('#find').addEventListener('input', (e) => { const q = e.target.value.toLowerCase(); $('#results').classList.toggle('searching', !!q);
  for (const li of $('#results').children) li.classList.toggle('hit', !!q && li.textContent.toLowerCase().includes(q)); });
$('#moreBtn').addEventListener('click', () => { const more = $('#more'); const open = more.hidden; more.hidden = !open; $('#moreBtn').setAttribute('aria-expanded', String(open));
  if (!open || more.dataset.loaded) return; if (OK) more.setAttribute('aria-busy', 'true');
  setTimeout(() => { more.textContent = 'Created 3 May; changed by the owner.'; more.dataset.loaded = '1'; more.removeAttribute('aria-busy'); }, 400); });`;

/** A data: URL of the kept (ok) or the broken page. */
export function interactionPage(ok) {
  const js = `const OK = ${ok}; const $ = (s) => document.querySelector(s);${MODALITY_JS}${MENU_JS}${DIALOG_JS}${TIP_JS}${DRAG_JS}${ZOOM_JS}${CONTEXT_JS}${FIND_JS}`;
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${STYLE(ok)}</style>${BODY(ok)}<script>${js}</script>`;
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}
