// kit/guard.js: disabled controls stay focusable (docs/19 §7). Part: guardPart, started by kit.js
// for the whole page (no data-kit attribute).
// A control is disabled with aria-disabled="true" on it or on a group around it, never the native
// `disabled` attribute, so it keeps its Tab stop and its place in a roving group, and a control
// that turns disabled while focused keeps focus. aria-disabled stops nothing by itself, so this
// guard blocks every change before any handler runs (capture phase on the document): click,
// Enter, Space, the value keys of native inputs, typing, paste, cut, drop, drag and wheel. A busy
// button or switch (aria-busy="true") counts as disabled too. A disabled field sends no value:
// its entries leave the form data. Tab, Escape and the arrows of roving groups still work, and
// pointer-down still reaches the page, so light dismiss and tooltips that say why keep working.
// Text fields also take `readonly` in the markup (readonly fields skip constraint validation);
// drop `required` from a disabled check box or select, which the browser would still validate.
import { doc, on } from './core.js';

const BUSY_CONTROL = 'button, [role="button"], [role="switch"]';
// Native inputs whose keys change the value (radios move between options, so their arrows pass).
const VALUE_INPUT = /^(range|number|date|time|datetime-local|month|week|color)$/;
const VALUE_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);

const elementOf = (node) => (node && node.nodeType === 1 ? node : node && node.parentElement) || null;
// The disabled control (or group) `node` is in, or null.
export function offControl(node) {
  const el = elementOf(node);
  if (!el || !el.closest) return null;
  const off = el.closest('[aria-disabled="true"]');
  if (off) return off;
  const busy = el.closest(BUSY_CONTROL);
  return busy && busy.getAttribute('aria-busy') === 'true' ? busy : null;
}
const stop = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
const isSelect = (el) => el.localName === 'select';
const isValueInput = (el) => el.localName === 'input' && VALUE_INPUT.test(el.type || '');

// A key that would act on, or change, the disabled control under focus.
function blockedKey(e) {
  const k = e.key;
  if (k === 'Enter' || k === ' ' || k === 'Spacebar') return true;
  const el = e.target;
  if (isSelect(el)) return VALUE_KEYS.has(k) || (k.length === 1 && !e.ctrlKey && !e.metaKey);
  return isValueInput(el) && VALUE_KEYS.has(k);
}
function onKey(e) {
  if (offControl(e.target) && blockedKey(e)) stop(e);
}
function onActivate(e) {
  if (offControl(e.target)) stop(e);
}
// A typed, pasted or dropped edit; a text field keeps its caret and selection keys.
function onEdit(e) {
  if (offControl(e.target)) stop(e);
}
function onDragOver(e) { // no preventDefault here: that would accept the drop
  if (!offControl(e.target)) return;
  e.stopImmediatePropagation();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
}
// A native range or select acts on press (drag, picker): keep the press from it, keep the focus.
function onPress(e) {
  const el = elementOf(e.target);
  if (!el || !(isSelect(el) || isValueInput(el)) || !offControl(el)) return;
  e.preventDefault();
  if (el.focus) el.focus({ preventScroll: true });
}
function onWheel(e) {
  const el = elementOf(e.target);
  if (el && (isSelect(el) || isValueInput(el)) && offControl(el)) e.preventDefault();
}
// The form data leaves out every value of a disabled field, as native `disabled` would.
export function dropDisabledEntries(form, data) {
  const fields = Array.from(form.elements || []).filter((f) => f.name && offControl(f));
  if (!fields.length) return;
  const names = new Set(fields.map((f) => f.name));
  const keep = [];
  for (const [name, value] of data.entries()) { // only the names a disabled field shares are rebuilt
    if (names.has(name) && !fields.some((f) => f.name === name && sends(f, value))) keep.push([name, value]);
  }
  names.forEach((n) => data.delete(n));
  keep.forEach(([n, v]) => data.append(n, v));
}
function sends(f, value) {
  if (f.type === 'checkbox' || f.type === 'radio') return f.checked && (f.value || 'on') === value;
  if (f.type === 'file') return typeof value !== 'string';
  if (isSelect(f)) return Array.from(f.selectedOptions || []).some((o) => o.value === value);
  return String(f.value) === String(value);
}
function onFormData(e) {
  if (e.formData && e.target) dropDisabledEntries(e.target, e.formData);
}

function setupGuard() {
  const capture = { capture: true };
  const active = { capture: true, passive: false };
  on(doc, 'click', 'guard', onActivate, capture);
  on(doc, 'auxclick', 'guard', onActivate, capture);
  on(doc, 'dblclick', 'guard', onActivate, capture);
  on(doc, 'keydown', 'guard', onKey, capture);
  for (const type of ['beforeinput', 'paste', 'cut', 'drop', 'dragstart', 'dragenter']) on(doc, type, 'guard', onEdit, capture);
  on(doc, 'dragover', 'guard', onDragOver, capture);
  on(doc, 'mousedown', 'guard', onPress, capture);
  on(doc, 'touchstart', 'guard', onPress, active);
  on(doc, 'wheel', 'guard', onWheel, active);
  on(doc, 'formdata', 'guard', onFormData, capture);
}

export const guardPart = { name: 'guard', setup: setupGuard };
