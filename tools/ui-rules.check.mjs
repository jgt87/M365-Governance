// UI rules that reading the source can hold, as a dependency-free node:test (Node 22+): palette
// layers, state tints, flat surfaces, theme switching, text on accent fills, font families, spacing
// and radius steps, control heights, clickable elements, z-index bands, scroll gutters, image sizes,
// scrollbars and icon sizes, case and italics, cursors, pointer drags, wheel listeners, touch-action
// and user-select (rules/ui.md, design.md, interaction.md; docs/01, 02, 17, 19).
// Copy to tests/, run with `node --test tests/ui-rules.test.mjs` (UI_RULES_SRC=path checks another
// folder; `node sync/audit.mjs` runs it against a project). Read-only. What design-rules.test.mjs
// holds (colour literals, the type scale, hover gate, focus rings, banned patterns, disabled
// controls) is not repeated here. Test folders and test files are skipped.
// A line that is right as it is carries `ui-rules: <why>` (on the line, or in a comment on the line
// above), and the reason is reviewed like a waiver.
// Each test name starts with its [tag]; sync/rule-checks.json points each rule at its tag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const CONFIG = {
  srcDir: process.env.UI_RULES_SRC || join(import.meta.dirname, '..', 'src'),
  // Generated, vendored and reference folders: none of it is the project's own UI source.
  skip: /(^|\/)(node_modules|dist|build|vendor|vendored|third[_-]party|coverage|release|playwright-report|test-results|storybook-static|\.next|\.git|corpus|fixtures?)\/|\.min\.(js|css)$|\.(map|d\.ts)$/,
  // A file with a line this long is minified or generated (a bundled report, an inlined library).
  generatedLine: 2000,
  // true when DESIGN.md opts in to uppercase labels (rules/design.md).
  uppercaseLabels: false,
  // true for a web view inside a native desktop app: controls keep the arrow cursor (docs/02 §1).
  nativeCursor: false,
  disabledCursor: 'not-allowed',
  controlHeightsPx: [24, 28, 32, 36],
  defaultControlPx: 32,
  minIconButtonPx: 28,
  spaceStepsPx: [2, 4, 8, 12, 16, 24, 32],
  // Spacing of 1-3px is a hairline or optical nudge, not a layout step.
  nudgeMaxPx: 3,
  // Literal z-index values a component may use inside its own stacking context.
  zLocalMax: 2,
  iconInControlPx: [14, 16],
  // Radius by role token (docs/01 §4): name -> [min, max] px.
  radiusRoles: { element: [4, 8], control: [4, 8], container: [6, 12], menu: [6, 12], popover: [6, 12], card: [10, 12], page: [8, 14], dialog: [8, 14] },
};

const WAIVED = /ui-rules:/;
// Tests hold the wrong forms on purpose, so they are left out.
// `.check.mjs`: the new-project scaffold's name for a copy-in test (see project-rules.test.mjs).
const IS_TEST = /(^|\/)(tests?|__tests__)\/|\.(test|spec|check)\.|(^|\/)test_[^/]+$/i;
const KIND = { css: /\.css$/i, code: /\.([cm]?[jt]sx?)$/i, markup: /\.(html?|[jt]sx|vue|svelte)$/i };

function walk(dir, rel = '') {
  let entries = [];
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return entries.flatMap((e) => {
    const r = rel ? `${rel}/${e.name}` : e.name;
    const path = e.isDirectory() ? `${r}/` : r;
    if (CONFIG.skip.test(path) || IS_TEST.test(path)) return [];
    return e.isDirectory() ? walk(join(dir, e.name), r) : [r];
  });
}

// ---------- reading: comments blanked (newlines kept, so an index still maps to its line) ----------

const blank = (m) => m.replace(/[^\n]/g, ' ');
export const stripCss = (s) => s.replace(/\/\*[\s\S]*?\*\//g, blank);
// Strings, template literals and regex literals are stepped over, so `//` in a URL stays.
const JS_TOKENS = /(\/\*[\s\S]*?\*\/)|(\/\/[^\n]*)|('(?:\\.|[^'\\\n])*'?|"(?:\\.|[^"\\\n])*"?|`(?:\\[\s\S]|[^`\\])*`?)|(\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n])+\/[a-z]*)/g;
export const stripJs = (s) => s.replace(JS_TOKENS, (m, block, line) => (block || line ? blank(m) : m));
const stripHtml = (s) => s.replace(/<!--[\s\S]*?-->/g, blank);
const lineOf = (text, index) => text.slice(0, index).split('\n').length;

function parse(file, text) {
  const lines = text.split('\n');
  if (KIND.css.test(file)) { const clean = stripCss(text); return { file, text, lines, clean, rules: cssRules(clean) }; }
  return { file, text, lines, clean: stripJs(/\.html?$/i.test(file) ? stripHtml(text) : text) };
}

/** The parsed project: style sheets, markup (HTML, JSX, Vue, Svelte) and every file that runs script. */
export function project(entries) {
  const files = entries.map(({ file, text }) => parse(file, text.replace(/\r\n/g, '\n')));
  return {
    css: files.filter((f) => KIND.css.test(f.file)),
    markup: files.filter((f) => KIND.markup.test(f.file)),
    script: files.filter((f) => KIND.code.test(f.file) || KIND.markup.test(f.file)),
  };
}

const waived = (f, line) => WAIVED.test(f.lines[line - 1] ?? '') || /^\s*(\/\*|\/\/|<!--|\{\/\*).*ui-rules:/.test(f.lines[line - 2] ?? '');
/** Adds "file:line [tag] what to do" unless the line (or the comment above it) waives it. */
function report(out, f, index, tag, msg) {
  const line = lineOf(f.clean, index);
  if (!waived(f, line)) out.push(`${f.file}:${line} [${tag}] ${msg}`);
}

// ---------- CSS rules, declarations and selectors ----------

function closeParen(s, open, o = '(', c = ')') {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === o) depth++;
    else if (s[i] === c && --depth === 0) return i;
  }
  return s.length - 1;
}

/** `s` with every call whose name matches `name` (a regex ending in "\(") removed, arguments and all. */
export function dropCalls(s, name) {
  const rx = new RegExp(name.source, 'g');
  let out = s;
  for (let m = rx.exec(out); m; m = rx.exec(out)) {
    const end = closeParen(out, m.index + m[0].length - 1);
    out = `${out.slice(0, m.index)} ${out.slice(end + 1)}`;
    rx.lastIndex = m.index + 1;
  }
  return out;
}

/** `s` split on `sep` outside parentheses and brackets. */
export function splitTop(s, sep) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if ('(['.includes(s[i])) depth++;
    else if (')]'.includes(s[i])) depth--;
    else if (s[i] === sep && depth === 0) { out.push(s.slice(from, i)); from = i + 1; }
  }
  out.push(s.slice(from));
  return out.map((x) => x.trim()).filter(Boolean);
}

function declsOf(body, at) {
  return splitAt(body).flatMap(({ text, from }) => {
    const m = text.match(/^(\s*)(--[\w-]+|[a-zA-Z-]+)\s*:([\s\S]*)$/);
    if (!m) return [];
    const prop = m[2].startsWith('--') ? m[2] : m[2].toLowerCase();
    return [{ prop, value: m[3].replace(/!important/i, '').trim(), at: at + from + m[1].length }];
  });
}
function splitAt(body) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i <= body.length; i++) {
    if (body[i] === '(') depth++;
    else if (body[i] === ')') depth--;
    else if ((i === body.length || body[i] === ';') && depth === 0) { out.push({ text: body.slice(from, i), from }); from = i + 1; }
  }
  return out;
}

/** Leaf rules: selector list, declarations with their index, and the at-rules around them. */
export function cssRules(clean) {
  const out = [], stack = [];
  let start = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '{') {
      if (stack.length) stack.at(-1).nested = true;
      stack.push({ prelude: clean.slice(start, i).trim(), selAt: start + (clean.slice(start, i).length - clean.slice(start, i).trimStart().length), open: i, nested: false });
      start = i + 1;
    } else if (ch === '}') {
      const r = stack.pop();
      if (r && !r.nested && !r.prelude.startsWith('@')) out.push(leaf(clean, r, i, stack));
      start = i + 1;
    } else if (ch === ';') start = i + 1;
  }
  return out;
}
function leaf(clean, r, close, stack) {
  const body = clean.slice(r.open + 1, close);
  // `apply`: the Tailwind utilities a rule pulls in with @apply, which are no declarations.
  const apply = [...body.matchAll(/@apply\s+([^;]+)/g)].flatMap((m) => m[1].trim().split(/\s+/));
  return { selector: r.prelude.replace(/\s+/g, ' '), selectors: splitTop(r.prelude.replace(/\s+/g, ' '), ','), selAt: r.selAt, context: stack.map((s) => s.prelude), decls: declsOf(body, r.open + 1), apply };
}

const allRules = (P) => P.css.flatMap((f) => f.rules.map((r) => ({ f, r })));
const noNot = (s) => dropCalls(s, /:not\(/);
const classesOf = (s) => [...s.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
const hasClass = (s, cls) => new RegExp(`\\.${esc(cls)}(?![\\w-])`).test(s);
const declOf = (r, prop) => r.decls.find((d) => d.prop === prop);

/** The last compound of a selector (after its last combinator outside brackets). */
export function lastCompound(sel) {
  let depth = 0, from = 0;
  for (let i = 0; i < sel.length; i++) {
    if ('(['.includes(sel[i])) depth++;
    else if (')]'.includes(sel[i])) depth--;
    else if (depth === 0 && /[\s>+~]/.test(sel[i])) from = i + 1;
  }
  return sel.slice(from).trim();
}
/** A state selector without its states: `.btn--primary:hover:not(:disabled)` -> `.btn--primary`. */
export function baseOf(sel) {
  return noNot(sel).replace(/\[[^\]]*\]/g, '').replace(/(?<!:):[\w-]+(\([^)]*\))?/g, '').replace(/\s+/g, ' ').trim();
}

const COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(|\b(?:white|black|red|green|blue|gray|grey|silver|orange|yellow|purple|pink|navy|teal|maroon|olive|lime|aqua|fuchsia)\b/i;
const isRawColour = (v) => COLOUR.test(v) && !/var\(|color-mix\(/.test(v);

/** Custom properties by name, every definition with its file. */
export function tokenMap(P) {
  const map = new Map();
  for (const { f, r } of allRules(P)) for (const d of r.decls) if (d.prop.startsWith('--')) map.set(d.prop, [...(map.get(d.prop) ?? []), { f, r, d }]);
  return map;
}
/** A length in px: a px or rem literal, or a var() chain that ends in one; null otherwise. */
export function resolvePx(value, tokens, depth = 0) {
  const v = value.trim();
  const px = v.match(/^(-?[\d.]+)px$/), rem = v.match(/^(-?[\d.]+)rem$/), ref = v.match(/^var\(\s*(--[\w-]+)\s*\)$/);
  if (px) return Number(px[1]);
  if (rem) return Number(rem[1]) * 16;
  if (v === '0') return 0;
  const def = ref && tokens.get(ref[1])?.[0];
  return def && depth < 6 ? resolvePx(def.d.value, tokens, depth + 1) : null;
}

const BUTTON_CLASS = /(?:^|-)(?:btn|button)$/;
/** A rule whose selector is the class alone (or element.class): where its base look is defined. */
const isBaseOf = (s, cls) => new RegExp(`^[a-z]*\\.${esc(cls)}$`).test(s);
// Button classes this project defines a base rule for (a class only used in descendant selectors comes
// from a sheet outside the folder and is judged there).
const buttonClasses = (rules) => [...new Set(rules.flatMap(({ r }) => r.selectors.flatMap(classesOf)).filter((c) => BUTTON_CLASS.test(c)))]
  .filter((c) => rules.some(({ r }) => r.selectors.some((s) => isBaseOf(s, c))));
/** A global rule for every button: button, [role=button] (with :not() states allowed), or *. */
const isGlobalButton = (s) => {
  const inner = s.match(/^:(?:where|is)\((.*)\)$/)?.[1];
  return inner ? splitTop(inner, ',').some(isGlobalButton) : /^(?:\*|button|\[role=["']?button["']?\])$/.test(noNot(s).trim());
};
const rulesWithClass = (rules, cls) => rules.filter(({ r }) => r.selectors.some((s) => hasClass(s, cls)));
const words = (t) => t.replace(/\$\{[^}]*\}/g, ' ').split(/\s+/).filter(Boolean);
/** Class attributes (class=, className=, also inside template strings) as { index, names }: only the
 *  text parts, never a variable or a condition in a {...} expression. */
export function classAttrs(f) {
  return [...f.clean.matchAll(/\bclass(?:Name)?\s*=\s*\\?(?:"([^"]*)"|'([^']*)'|(\{))/g)].map((m) => {
    if (!m[3]) return { index: m.index, names: words(m[1] ?? m[2]) };
    const open = m.index + m[0].length - 1;
    const expr = f.clean.slice(open + 1, closeParen(f.clean, open, '{', '}'));
    return { index: m.index, names: [...expr.matchAll(/'([^']*)'|"([^"]*)"|`([^`]*)`/g)].flatMap((x) => words(x[1] ?? x[2] ?? x[3])) };
  });
}
const classLists = (P) => P.script.flatMap((f) => classAttrs(f).map((a) => a.names));
/** A button class that only ever appears beside another button class is a modifier of it (the other carries the base rules). */
const isModifier = (lists, cls) => {
  const uses = lists.filter((l) => l.includes(cls));
  return uses.length > 0 && uses.every((l) => l.some((c) => c !== cls && BUTTON_CLASS.test(c)));
};

// ---------- [palette-layers] two layers once there is a palette ----------

const TOKEN_SCOPE = /^(?:(?::root|html|:host)(?:\[[^\]]*\]|:not\([^)]*\))*|\[data-theme[^\]]*\]|\.(?:dark|light))$/;
const isTokenRule = (r) => r.selectors.every((s) => TOKEN_SCOPE.test(s));

const isPalette = (d) => d.prop.startsWith('--palette-');
const markedDerived = (f, d) => /derived/i.test(f.lines[lineOf(f.clean, d.at) - 1]);

function paletteDecl(out, f, r, d) {
  const custom = d.prop.startsWith('--');
  if (isTokenRule(r) && custom && !isPalette(d) && isRawColour(d.value) && !markedDerived(f, d)) report(out, f, d.at, 'palette-layers', `${d.prop}: ${d.value} is a raw colour in a role token: point it at a --palette-* token, or mark the shade /* derived: <its contrast> */`);
  if (!isTokenRule(r) && !custom && /var\(\s*--palette-/.test(d.value)) report(out, f, d.at, 'palette-layers', `${r.selector} reads ${d.value}: components use role tokens, never --palette-*`);
}

export function paletteLayers(P) {
  const rules = allRules(P);
  if (!rules.some(({ r }) => r.decls.some(isPalette))) return [];
  const out = [];
  for (const { f, r } of rules) for (const d of r.decls) paletteDecl(out, f, r, d);
  for (const f of P.script) for (const m of f.clean.matchAll(/var\(\s*--palette-[\w-]+/g)) report(out, f, m.index, 'palette-layers', `${m[0]}): components use role tokens, never --palette-*`);
  return out;
}

// ---------- [state-tint] hover and selected are tints of tokens ----------

const STATE_SEL = /:hover|:active|:checked|\[aria-(?:selected|pressed|current|checked)|\[data-(?:selected|active)|\.is-(?:selected|active)/;
const STATE_TOKEN = /^--(?:[\w-]+-)?(?:hover|active|selected|pressed)$/;
const PAINT = /^(?:background(?:-color)?|border(?:-(?:top|right|bottom|left|inline|block)(?:-start|-end)?)?(?:-color)?|outline(?:-color)?)$/;

export function stateTints(P) {
  const out = [];
  for (const { f, r } of allRules(P)) {
    const state = r.selectors.some((s) => STATE_SEL.test(noNot(s)));
    for (const d of r.decls) {
      if (STATE_TOKEN.test(d.prop) && isRawColour(d.value)) report(out, f, d.at, 'state-tint', `${d.prop}: ${d.value} is a new solid colour: derive it, e.g. color-mix(in srgb, var(--ink) 5%, transparent)`);
      else if (state && PAINT.test(d.prop) && COLOUR.test(dropCalls(d.value, /(?:var|color-mix)\(/))) report(out, f, d.at, 'state-tint', `${r.selector} paints ${d.prop}: ${d.value}: hover and selected are tints of tokens (var(--hover), color-mix())`);
    }
  }
  return out;
}

// ---------- [flat] shadows only on what floats ----------

const FLOATING = /menu|pop(?:over|up)?(?![a-z])|dialog|modal|toast|tooltip|drawer|sheet|dropdown|listbox|overlay|flyout|palette|snackbar|float|lift|drag|grab|backdrop/i;
// Only controls are judged: a panel, toolbar or card may float over a canvas (a canvas-edge control),
// and a card on a board is content, which the selector alone cannot tell apart.
const RESTING = /btn|button|field|input|chip|badge|(?<![a-z])tabs?(?![a-z])/i;

function blurOf(layer) {
  const nums = dropCalls(layer, /(?:var|color-mix|rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/).match(/-?[\d.]+(?:px|rem|em)?/g) ?? [];
  return nums.length >= 3 ? parseFloat(nums[2]) : 0;
}
/** A declaration that raises its box: a --shadow-* token or a blurred outer shadow, or drop-shadow(). */
export function elevates(d) {
  if (d.prop === 'filter') return /drop-shadow\(/.test(d.value);
  if (d.prop !== 'box-shadow') return false;
  return splitTop(d.value, ',').some((l) => !/\binset\b/.test(l) && (/var\(\s*--shadow-/.test(l) || blurOf(l) > 0));
}

export function flatSurfaces(P) {
  const out = [];
  for (const { f, r } of allRules(P)) {
    for (const d of r.decls.filter(elevates)) {
      for (const s of r.selectors.filter((x) => RESTING.test(x) && !FLOATING.test(x))) report(out, f, d.at, 'flat', `${s} has ${d.prop}: ${d.value}: flat by default; a shadow only on what floats (menu, popover, dialog, toast, a dragged item); use a border or a fill`);
    }
  }
  return out;
}

// ---------- [theme-switch] [data-theme] or .dark on <html>, from the OS, persisted ----------

const THEME_WRITE = /\.dataset\.theme\s*=(?!=)|setAttribute\(\s*['"]data-theme['"]|classList\.(?:add|toggle|remove|replace)\(\s*['"](?:dark|light)['"]/g;

export function themeSwitch(P) {
  const out = [];
  for (const { f, r } of allRules(P)) for (const s of r.selectors) if (/(?:^|[\s>+~])body(?:\.(?:dark|light)\b|\[data-theme)/.test(s)) report(out, f, r.selAt, 'theme-switch', `${s}: the theme goes on <html> ([data-theme] or .dark), not body`);
  const writes = P.script.flatMap((f) => [...f.clean.matchAll(THEME_WRITE)].map((m) => ({ f, m })));
  for (const { f, m } of writes) if (/\bbody\b/.test(f.clean.split('\n')[lineOf(f.clean, m.index) - 1])) report(out, f, m.index, 'theme-switch', 'set the theme on document.documentElement, not body');
  if (!writes.length) return out;
  const { f, m } = writes[0];
  if (![...P.script, ...P.css].some((x) => /prefers-color-scheme/.test(x.clean))) report(out, f, m.index, 'theme-switch', 'the first theme follows prefers-color-scheme (matchMedia, or the CSS media query when no theme is set)');
  return out;
}

// ---------- [on-accent] text on accent fills ----------

const ACCENT_FILL = /^var\(\s*--accent(?:-(?:hover|active|strong|pressed|emphasis))?\s*\)$/;
// Parts that carry no text: a bar, a track, a dot, a pseudo-element.
const NO_TEXT = /::|track|thumb|fill|(?<![a-z])bar|indicator|knob|dot|line|progress|meter|range|slider|switch|ring|mark|spark|handle|underline|swatch|check|radio/i;
// A line or a dot (4px or less across) holds no text either.
const thin = (r) => ['height', 'width'].some((p) => Number(declOf(r, p)?.value.match(/^([\d.]+)px$/)?.[1] ?? Infinity) <= 4);
// The token may be named for its role in another way (--accent-foreground, --accent-fg).
const onAccentColour = (d) => d?.prop === 'color' && /^var\(\s*--(?:on-accent|accent-(?:fg|foreground|contrast|text))\s*\)$/.test(d.value);

function accentFault(out, f, r, colourOf) {
  const fill = r.decls.find((d) => /^background(?:-color)?$/.test(d.prop) && ACCENT_FILL.test(d.value));
  const colour = declOf(r, 'color');
  if (!fill || thin(r)) return;
  if (colour && !onAccentColour(colour)) report(out, f, colour.at, 'on-accent', `${r.selector}: text on an accent fill uses var(--on-accent), not ${colour.value}`);
  if (!colour) for (const s of r.selectors.filter((x) => !NO_TEXT.test(x))) stateFault(out, f, s, fill, colourOf);
}
/** A state (hover, selected) that paints the fill and keeps its base's text colour. */
function stateFault(out, f, s, fill, colourOf) {
  const base = baseOf(s);
  const inherited = colourOf.get(base) ?? colourOf.get(lastCompound(base));
  if (base !== s && inherited && !onAccentColour(inherited)) report(out, f, fill.at, 'on-accent', `${s}: this state paints the accent fill but keeps the color ${inherited.value} of ${base}: set color: var(--on-accent) with the fill`);
}

export function onAccent(P) {
  const rules = allRules(P);
  // The text colour each base selector sets. A fill whose rule and base set none is not judged: the
  // text may sit in a child that sets its own.
  const colourOf = new Map(rules.flatMap(({ r }) => (declOf(r, 'color') ? r.selectors.map((s) => [s, declOf(r, 'color')]) : [])));
  const out = [];
  for (const { f, r } of rules) accentFault(out, f, r, colourOf);
  return out;
}

// ---------- [fonts] one UI family, one mono, no font CDN ----------

const FONT_CDN = /fonts\.googleapis\.com|fonts\.gstatic\.com|use\.typekit\.net|fonts\.bunny\.net|rsms\.me\/inter|fast\.fonts\.net|@import\s+(?:url\()?\s*['"]?https?:\/\/[^\s'")]*|https?:\/\/[^\s'"`)]+\.(?:woff2?|ttf|otf)\b/g;
const FONT_KEYWORDS = /^(?:inherit|initial|unset|revert|caption|icon|menu|message-box|small-caption|status-bar)$/;
const FONT_HEAD = /^(?:(?:normal|italic|oblique|small-caps|bold|bolder|lighter|\d{3}|[\w-]*condensed|[\w-]*expanded)\s+)*(?:[\d.]+[a-z%]*|var\([^)]*\)|xx?-small|small|medium|large|xx?-large|smaller|larger)(?:\s*\/\s*(?:[\d.]+[a-z%]*|var\([^)]*\)|normal))?\s+/;
const isMono = (fam) => /mono|consolas|courier|menlo|monaco|code/i.test(fam);
// Emoji and symbol fonts draw glyphs, not text; the generic mono keywords name the mono role itself.
const NOT_A_FAMILY = /emoji|symbol|^(?:ui-)?monospace$/i;

/** The first family a declaration names, lower case; null when it names none or reads a token. */
const namesFont = (d) => d.prop === 'font-family' || d.prop === 'font' || /^--font(?:-[\w-]+)?$/.test(d.prop);
/** The family list a declaration writes out; null when it reads a token or names no size (font: inherit). */
function familyList(d) {
  if (!namesFont(d) || /var\(\s*--(?:font|type)/.test(d.value)) return null;
  if (d.prop !== 'font') return d.value;
  const list = d.value.replace(FONT_HEAD, '');
  return list === d.value ? null : list;
}
export function familyOf(d) {
  const first = (splitTop(familyList(d) ?? '', ',')[0] ?? '').replace(/["']/g, '').trim().toLowerCase();
  return !first || FONT_KEYWORDS.test(first) || /^[\d.]|\(/.test(first) ? null : first;
}

export function fonts(P) {
  const out = [];
  for (const f of [...P.css, ...P.script]) for (const m of f.clean.matchAll(FONT_CDN)) report(out, f, m.index, 'fonts', `${m[0]}: bundle webfonts with the app (a font package or a local file), no runtime CDN`);
  const fams = allRules(P).flatMap(({ f, r }) => r.decls.map((d) => ({ f, d, fam: familyOf(d) })).filter((x) => x.fam && !NOT_A_FAMILY.test(x.fam)));
  for (const mono of [false, true]) {
    const of = fams.filter((x) => isMono(x.fam) === mono);
    for (const x of of.filter((y) => y.fam !== of[0].fam)) report(out, x.f, x.d.at, 'fonts', `${x.fam} is a second ${mono ? 'mono' : 'UI'} family (the first is ${of[0].fam}): one UI family and one mono, hierarchy from weight`);
  }
  return out;
}

// ---------- [spacing] 4px steps as rem tokens; radius by role ----------

const SPACE_PROP = /^(?:padding|margin|gap|row-gap|column-gap|grid-gap|scroll-padding|scroll-margin)(?:-[\w-]+)?$/;
const RADIUS_PROP = /^border(?:-[\w-]+)?-radius$/;
const literalPx = (v) => [...dropCalls(v, /(?:calc|min|max|clamp|var)\(/).matchAll(/(?<![\w.-])-?([\d.]+)px\b/g)].map((m) => Number(m[1]));

function spaceUse(out, f, d) {
  const big = literalPx(d.value).filter((px) => px > CONFIG.nudgeMaxPx);
  if (SPACE_PROP.test(d.prop) && big.length) {
    const off = big.filter((px) => !CONFIG.spaceStepsPx.includes(px));
    report(out, f, d.at, 'spacing', `${d.prop}: ${d.value}: spacing comes from the --space-* tokens (rem, 4px steps)${off.length ? `; ${off.join(', ')}px is off the ${CONFIG.spaceStepsPx.join(' ')} steps` : ''}`);
  }
  if (RADIUS_PROP.test(d.prop) && big.length) report(out, f, d.at, 'spacing', `${d.prop}: ${d.value}: radius comes from a --radius-* role token (controls 4-8, menus 6-12, cards 10-12, --radius-full for one-line pills)`);
}
function spaceToken(out, f, d, tokens) {
  const steps = CONFIG.spaceStepsPx.map((px) => px / 16);
  const rem = Number(d.value.match(/^([\d.]+)rem$/)?.[1]);
  if (/^--space-[\w-]+$/.test(d.prop) && d.value !== '0' && !steps.includes(rem)) report(out, f, d.at, 'spacing', `${d.prop}: ${d.value}: a space token is a 4px step in rem (${steps.join(' ')}rem)`);
  radiusToken(out, f, d, tokens);
}
function radiusToken(out, f, d, tokens) {
  const role = d.prop.match(/^--radius-([\w-]+)$/)?.[1];
  const range = CONFIG.radiusRoles[role];
  const px = range && resolvePx(d.value, tokens);
  if (range && px !== null && (px < range[0] || px > range[1])) report(out, f, d.at, 'spacing', `${d.prop}: ${px}px: a ${role} radius is ${range[0]}-${range[1]}px`);
}

export function spacing(P, tokens = tokenMap(P)) {
  const out = [];
  for (const { f, r } of allRules(P)) for (const d of r.decls) (d.prop.startsWith('--') ? spaceToken(out, f, d, tokens) : spaceUse(out, f, d));
  return out;
}

// ---------- [control-height] 24/28/32/36, inputs match buttons, square icon buttons ----------

const ICON_BUTTON = /(?:^|-)icon-?(?:button|btn)(?:--[\w-]+)?$|(?:^|-)btn--icon$/;
// The default button and the default field: one short prefix at most (kit-, ui-), and never an icon,
// tool, rail or tab button, which have sizes of their own.
const FIELD_CLASS = /^(?:[a-z]{1,4}-)?(?:field|input|select)$/;
const TEXT_BUTTON = /^(?!(?:icon|rail|tool|tab|close|nav|menu|chip)-)(?:[a-z]{1,4}-)?(?:btn|button)$/;

function heightTokens(out, tokens) {
  for (const [name, defs] of tokens) {
    if (!/^--control-h(?:-[\w-]+)?$/.test(name)) continue;
    for (const { f, d } of defs) {
      const px = resolvePx(d.value, tokens);
      if (px !== null && !CONFIG.controlHeightsPx.includes(px)) report(out, f, d.at, 'control-height', `${name}: ${px}px: control heights are ${CONFIG.controlHeightsPx.join(', ')}px`);
      else if (name === '--control-h' && px !== null && px !== CONFIG.defaultControlPx) report(out, f, d.at, 'control-height', `--control-h: ${px}px: the default control is ${CONFIG.defaultControlPx}px`);
    }
  }
}
function iconButtons(out, rules, tokens) {
  for (const { f, r } of rules) {
    if (!r.selectors.some((s) => !s.includes('::') && classesOf(lastCompound(s)).some((c) => ICON_BUTTON.test(c)))) continue;
    const w = declOf(r, 'width'), h = declOf(r, 'height');
    for (const d of [w, h].filter(Boolean)) {
      const px = resolvePx(d.value, tokens);
      if (px !== null && px < CONFIG.minIconButtonPx) report(out, f, d.at, 'control-height', `${r.selector} ${d.prop}: ${d.value}: an icon button is at least ${CONFIG.minIconButtonPx}px clickable`);
    }
    if (w && h && w.value !== h.value && resolvePx(w.value, tokens) !== resolvePx(h.value, tokens)) report(out, f, w.at, 'control-height', `${r.selector}: width ${w.value} and height ${h.value}: an icon button is square`);
  }
}
/** Top-level rules whose selector is exactly one class (or element.class) of the kind, that set a height. */
const baseHeights = (rules, kind) => rules.filter(({ r }) => !r.context.length && r.selectors.some((s) => /^[a-z]*\.[\w-]+$/.test(s) && kind.test(s.split('.')[1]))).map(({ f, r }) => ({ f, r, d: declOf(r, 'height') })).filter((x) => x.d && /^(?:[\d.]+(?:px|rem)|var\(.*\))$/.test(x.d.value));

export function controlHeights(P, tokens = tokenMap(P)) {
  const out = [];
  const rules = allRules(P);
  heightTokens(out, tokens);
  iconButtons(out, rules, tokens);
  const button = baseHeights(rules, TEXT_BUTTON)[0];
  // A textarea grows with its text, so it has no control height.
  const fields = baseHeights(rules, FIELD_CLASS).filter((x) => x.d.value !== 'auto' && !x.r.selectors.some((s) => s.startsWith('textarea')));
  for (const { f, r, d } of button ? fields : []) {
    const same = d.value === button.d.value || (resolvePx(d.value, tokens) ?? NaN) === resolvePx(button.d.value, tokens);
    if (!same) report(out, f, d.at, 'control-height', `${r.selector} height: ${d.value}: inputs match buttons (${button.r.selector} is ${button.d.value})`);
  }
  return out;
}

// ---------- [clickable] buttons, not clickable divs; icon-only buttons get aria-label ----------

/** Index of the `>` that ends the tag starting at `from` (quotes and {...} skipped). */
export function tagEnd(s, from) {
  let q = '', depth = 0;
  for (let i = from + 1; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q) q = ''; continue; }
    if ('"\'`'.includes(c)) q = c;
    else if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth <= 0) return i;
  }
  return s.length - 1;
}
const tags = (f, name) => [...f.clean.matchAll(new RegExp(`<(${name})\\b`, 'g'))].map((m) => ({ m, tag: f.clean.slice(m.index, tagEnd(f.clean, m.index) + 1) }));

// Tags that draw an icon and no text. Any other component may render text (a label prop), so a
// button holding one is not judged.
const ICON_TAG = /^<\/?(?:svg|path|use|g|circle|rect|line|polyline|polygon|title|i|img|Icon|[A-Z]\w*Icon)\b/;
export function iconOnly(inner) {
  const content = inner.replace(/\{\s*\}/g, '');
  const tagsIn = content.match(/<\/?[A-Za-z][^>]*>/g) ?? [];
  if (!tagsIn.length || !tagsIn.every((t) => ICON_TAG.test(t))) return false;
  if (/<img\b[^>]*\salt\s*=\s*["'][^"']+/.test(content) || /<title\b/.test(content)) return false;
  const text = content.replace(/<[^>]*>/g, '');
  return !text.includes('{') && text.replace(/&[\w#]+;/g, 'x').trim() === '';
}

// Not a control: a decorative surface (aria-hidden: a backdrop that also closes on Esc), an element
// with a keyboard path of its own (role or tabIndex), or a click that only stops propagation.
const NOT_A_CONTROL = /\s(?:role|tab[iI]ndex)\s*=|\saria-hidden(?:\s*=\s*(?:["']true["']|\{\s*true\s*\})|(?=[\s/>]))|\son[cC]lick\s*=\s*\{\s*\(?\s*\w*\s*\)?\s*=>\s*\w+\.stopPropagation\(\)\s*\}/;
// A spread ({...attributes}) may bring role and tabIndex with it (a sortable item's props).
const SPREAD = /\{\s*\.\.\./;
// A backdrop or scrim: a full-cover layer whose click closes what is above it (Esc does it too).
const BACKDROP = /\b(?:fixed|absolute)\b[^"'`]*\binset-0\b|\binset-0\b[^"'`]*\b(?:fixed|absolute)\b|backdrop|overlay|scrim/i;
/** A table row whose click repeats a button or link inside it: the keyboard reaches that one. */
const rowWithControl = (f, m) => m[1] === 'tr' && /<(?:button|a)\b/.test(f.clean.slice(m.index, f.clean.indexOf('</tr>', m.index)));
// A click on the drawing surface itself (deselect, place an object): the canvas is not a control.
const SURFACE_CLICK = /\bon[cC]lick\s*=\s*\{[\w.]*(?:canvas|stage|surface|board|background)\w*click\b/i;
const notAControl = (f, m, tag) => NOT_A_CONTROL.test(tag) || SPREAD.test(tag) || BACKDROP.test(tag) || SURFACE_CLICK.test(tag) || rowWithControl(f, m);
// A `design:` marker in the opening tag (a comment, blanked in `clean`, so read from the text) or on
// the line above says why the wrapper is no control; the other ported checks honour it (a canvas
// app audit, 26 Nov 2026).
const designMarked = (f, m, tag) => /design:/.test(f.text.slice(m.index, m.index + tag.length)) || /design:/.test(f.lines[lineOf(f.clean, m.index) - 2] ?? '');
function clickableTags(out, f) {
  for (const { m, tag } of tags(f, 'div|span|li|tr|td|th|p|img|svg|section|article|header|footer|aside|main|i|ul|ol|figure|a')) {
    const passive = m[1] !== 'a' || !/\shref\s*=/.test(tag);
    if (passive && /\son[cC]lick\s*=/.test(tag) && !notAControl(f, m, tag) && !designMarked(f, m, tag)) report(out, f, m.index, 'clickable', `<${m[1]} onClick>: a clickable thing is a <button type="button"> (aria-pressed for a toggle)`);
  }
}
/** The content of an unnamed button; null when it is named, self-closing or unclosed. */
function unnamedContent(f, m, tag) {
  const close = f.clean.indexOf('</button>', m.index);
  // In plain HTML a button with a data-* hook is enhanced by script, which may name it at run time.
  const enhanced = /\.html?$/i.test(f.file) && /\sdata-[\w-]+/.test(tag);
  const named = /\saria-label(?:ledby)?\s*=/.test(tag);
  return enhanced || named || tag.endsWith('/>') || close < 0 ? null : f.clean.slice(m.index + tag.length, close);
}
function iconButtonNames(out, f) {
  for (const { m, tag } of tags(f, 'button')) {
    const inner = unnamedContent(f, m, tag);
    if (inner === null || !iconOnly(inner)) continue;
    report(out, f, m.index, 'clickable', /\stitle\s*=/.test(tag) ? 'an icon-only button has a title but no aria-label: title is not announced reliably, and never on touch' : 'an icon-only button gets aria-label (a word for what it does)');
  }
}

export function clickables(P) {
  const out = [];
  for (const f of P.markup) { clickableTags(out, f); iconButtonNames(out, f); }
  return out;
}

// ---------- [z-bands] z-index from named band tokens, no shared values ----------

const localZ = (n) => n >= -1 && n <= CONFIG.zLocalMax;

const zMsg = (n) => `z-index ${n}: use a named band token (var(--z-popover) ...), listed once in DESIGN.md`;
const literalZ = (d) => d.prop === 'z-index' && /^-?\d+$/.test(d.value) && !localZ(Number(d.value));

export function zBands(P, tokens = tokenMap(P)) {
  const out = [];
  for (const { f, r } of allRules(P)) for (const d of r.decls.filter(literalZ)) report(out, f, d.at, 'z-bands', zMsg(d.value));
  // Script is left out: a zIndex there orders objects inside a canvas library, or lifts an overlay a
  // content script puts on a page it does not own; neither is one of the app's bands. Class strings
  // are read: a Tailwind z-50 or z-[999] is the same literal (a test audit, 24 Nov 2026).
  for (const f of P.script) tailwindZ(out, f);
  sharedBands(out, tokens);
  return [...new Set(out)];
}
// z-50, z-[999], md:z-40, -z-10: a literal layer in a class string. z-(--z-popover), z-[var(--z-popover)]
// and a named theme layer (z-popover) read a band.
const TW_Z = /^(?:[\w-]+:)*(-?)z-(?:(\d+)|\[(-?\d+)\])$/;
const CLASS_HELPER = /\b(?:cn|clsx|classnames|classNames|cx|cva|tv|twMerge|twJoin)\(/g;
/** Class names in the string arguments of cn(), clsx(), cva() and the like, as { index, names }. */
export function helperClasses(f) {
  return [...f.clean.matchAll(CLASS_HELPER)].map((m) => {
    const open = m.index + m[0].length - 1;
    const body = f.clean.slice(open + 1, closeParen(f.clean, open));
    return { index: m.index, names: [...body.matchAll(/'([^']*)'|"([^"]*)"|`([^`]*)`/g)].flatMap((x) => words(x[1] ?? x[2] ?? x[3])) };
  });
}
function tailwindZ(out, f) {
  for (const { index, names } of [...classAttrs(f), ...helperClasses(f)]) {
    for (const m of names.map((n) => n.match(TW_Z)).filter(Boolean)) {
      const v = Number(m[2] ?? m[3]) * (m[1] ? -1 : 1);
      if (!localZ(v)) report(out, f, index, 'z-bands', `${m[0]}: ${zMsg(v)}`);
    }
  }
}
function sharedBands(out, tokens) {
  const seen = new Map();
  for (const [name, defs] of [...tokens].filter(([n]) => /^--z-/.test(n))) {
    const { f, d } = defs[0];
    const other = seen.get(d.value);
    if (other) report(out, f, d.at, 'z-bands', `${name} and ${other} share z-index ${d.value}: two layers never share a value; give each band its own`);
    else seen.set(d.value, name);
  }
}

// ---------- [scroll-gutter] scrollbar-gutter: stable on panels that scroll ----------

const scrollsY = (d) => (d.prop === 'overflow-y' && /^(?:auto|scroll)$/.test(d.value)) || (d.prop === 'overflow' && /^(?:\S+\s+)?(?:auto|scroll)$/.test(d.value));
// Floating lists, pickers and text boxes size to their content, a code sample scrolls sideways, a
// narrow tool strip has no room for a gutter, and the page itself is not a panel. A table's header
// and row fills would stop at an unpainted gutter, so a table re-fits instead (docs/17 §4).
const NOT_PANEL = /(?<![a-z])table(?![a-z])|menu|listbox|pop(?:over|up)?(?![a-z])|flyout|picker|dropdown|option|combobox|palette|tooltip|select|textarea|suggest|autocomplete|toolbar|(?<![a-z])(?:rail|tools)(?![a-z])|sample|snippet|rich-editor|(?<![a-z])(?:pre|code|text|input)(?![a-z])|^(?:html|body|:root)$/i;
const gutterKey = (s) => classesOf(lastCompound(s)).at(-1) ?? s;

export function scrollGutters(P) {
  const rules = allRules(P);
  const stable = rules.filter(({ r }) => /^stable/.test(declOf(r, 'scrollbar-gutter')?.value ?? ''));
  if (stable.some(({ r }) => r.selectors.includes('*'))) return [];
  const keys = new Set(stable.flatMap(({ r }) => r.selectors.map(gutterKey)));
  const out = [];
  for (const { f, r } of rules) {
    const d = r.decls.find(scrollsY);
    if (!d || declOf(r, 'scrollbar-width')?.value === 'none') continue;
    for (const s of r.selectors.filter((x) => !NOT_PANEL.test(x) && !keys.has(gutterKey(x)))) report(out, f, d.at, 'scroll-gutter', `${s} can scroll: add scrollbar-gutter: stable, so its content does not jump when the bar appears`);
  }
  return out;
}

// ---------- [img-size] images carry width and height ----------

export function imageSizes(P) {
  const out = [];
  for (const f of P.markup) {
    // Only a file named in the source (src="logo.svg") has a size known when the markup is written; a
    // src from data (an upload, a screenshot) or a spread of props is judged in the browser.
    for (const { m, tag } of tags(f, 'img').filter(({ tag }) => /\ssrc\s*=\s*["']/.test(tag) && !SPREAD.test(tag))) if (!/\swidth\s*=/.test(tag) || !/\sheight\s*=/.test(tag)) report(out, f, m.index, 'img-size', '<img> carries width and height matching the file, so its space is reserved before it loads');
  }
  return out;
}

// ---------- [scrollbar-icon] thin 8px scrollbars, transparent track, pill thumb; icons 14-16px in controls ----------

// A tool rail or toolbar button takes 20px icons; a gallery tile or swatch shows a preview, not an icon.
const TOOL_RAIL = /rail|tool|(?<![a-z])tb(?![a-z])/i;
const PREVIEW_TILE = /gallery|tile|preview|thumb|swatch/i;
const ICON_IN_CONTROL = /(?:btn|button|field|input|select|tab|menu__item|menu-item|option|chip|segmented)[\w-]*(?:\[[^\]]*\]|:[\w-]+(?:\([^)]*\))?)*\s*(?:>\s*)?(?:svg|\.[\w-]*icon)(?![\w-])/i;

function scrollbarDecl(out, f, s, d, tokens) {
  const track = /::-webkit-scrollbar-track$/.test(s) && /^background(?:-color)?$/.test(d.prop);
  if (track && d.value !== 'transparent') report(out, f, d.at, 'scrollbar-icon', `${s}: the scrollbar track is transparent`);
  const px = /^(?:width|height)$/.test(d.prop) ? resolvePx(d.value, tokens) : null;
  if (px !== null && /::-webkit-scrollbar$/.test(s) && ![0, 8].includes(px)) report(out, f, d.at, 'scrollbar-icon', `${s} ${d.prop}: ${d.value}: scrollbars are 8px`);
  if (px !== null) iconSize(out, f, s, d, px);
}
function iconSize(out, f, s, d, px) {
  const sizes = TOOL_RAIL.test(s) ? [...CONFIG.iconInControlPx, 20] : CONFIG.iconInControlPx;
  if (ICON_IN_CONTROL.test(s) && !PREVIEW_TILE.test(s) && !sizes.includes(px)) report(out, f, d.at, 'scrollbar-icon', `${s} ${d.prop}: ${d.value}: an icon in a control is ${CONFIG.iconInControlPx.join(' or ')}px (20px in a tool rail)`);
}
function scrollbarProps(out, f, d) {
  if (d.prop === 'scrollbar-width' && d.value === 'auto') report(out, f, d.at, 'scrollbar-icon', 'scrollbar-width: thin');
  const parts = d.prop === 'scrollbar-color' ? d.value.split(/\s+(?![^(]*\))/) : [];
  if (parts.length === 2 && parts[1] !== 'transparent') report(out, f, d.at, 'scrollbar-icon', `scrollbar-color: ${d.value}: the track is transparent`);
}

export function scrollbarsAndIcons(P, tokens = tokenMap(P)) {
  const out = [];
  const rules = allRules(P);
  for (const { f, r } of rules) for (const d of r.decls) { scrollbarProps(out, f, d); for (const s of r.selectors) scrollbarDecl(out, f, s, d, tokens); }
  const thumbs = rules.filter(({ r }) => r.selectors.some((s) => /::-webkit-scrollbar-thumb$/.test(s)));
  // Any radius of half the 8px bar or more draws a pill.
  const pill = (d) => RADIUS_PROP.test(d.prop) && (/^(?:50%|var\(\s*--radius-(?:full|pill)\s*\))$/.test(d.value) || (resolvePx(d.value, tokens) ?? 0) >= 4);
  // `@apply rounded-full` rounds a Tailwind thumb the same way (a canvas app audit, 26 Nov 2026).
  const pillApplied = (r) => r.apply.some((u) => /^rounded-(?:full|\[9999px\])$/.test(u));
  if (thumbs.length && !thumbs.some(({ r }) => r.decls.some(pill) || pillApplied(r))) report(out, thumbs[0].f, thumbs[0].r.selAt, 'scrollbar-icon', `${thumbs[0].r.selector}: the thumb is a pill (border-radius: var(--radius-full))`);
  return out;
}

// ---------- [case] sentence case, no eyebrows, italics and mono only where they mean something ----------

// Italic is fine on em, cite, dfn and titles, on syntax colouring of code (a comment token), and on a
// control that shows the style it applies (the Italic button).
const ITALIC_OK = /(?:^|[\s>+~(])(?:em|i|cite|dfn|var|q|blockquote)(?![\w-])|title|term|quote|citation|italic|emphasis|\.(?:token|hljs|tk|cm|shiki|prism|syntax)(?:[-.\s]|$)/i;
// Chips and badges often hold an ID or a value, so only headings, labels, prices and controls are judged.
const MONO_BAD = /(?<![\w-])h[1-6](?![\w-])|title|heading|label|price|btn|button|(?<![a-z])(?:nav|tabs?)(?![a-z])/i;
const MONO_OK = /code|kbd|samp|pre|mono|(?<![a-z])id(?![a-z])|key|value|num|path|hash|sha|token|digit/i;
const EYEBROW = /eyebrow|kicker|overline|pretitle|supertitle/i;
const isMonoDecl = (d) => (d.prop === 'font-family' || d.prop === 'font') && (/var\(\s*--(?:font-mono|type-code)/.test(d.value) || isMono(familyOf(d) ?? ''));

// ::first-letter uppercase is what makes a lower-case value read in sentence case.
const titleCase = (r, d) => d.prop === 'text-transform' && !r.selectors.every((x) => x.includes('::first-letter'))
  && (d.value === 'capitalize' || (d.value === 'uppercase' && !CONFIG.uppercaseLabels));
function caseDecl(out, f, r, d) {
  if (titleCase(r, d)) report(out, f, d.at, 'case', `${r.selector} text-transform: ${d.value}: sentence case; uppercase labels only when DESIGN.md opts in (CONFIG.uppercaseLabels)`);
  const italic = d.prop === 'font-style' && /italic|oblique/.test(d.value);
  for (const s of italic ? r.selectors.filter((x) => !ITALIC_OK.test(x)) : []) report(out, f, d.at, 'case', `${s} is italic: italics only for a title or a defined term (cite, dfn, em); emphasis from weight or wording`);
  for (const s of isMonoDecl(d) ? r.selectors.filter((x) => MONO_BAD.test(x) && !MONO_OK.test(x)) : []) report(out, f, d.at, 'case', `${s} is mono: mono only for code, IDs, keys, file paths and values that align by character`);
}

export function caseRules(P) {
  const out = [];
  for (const { f, r } of allRules(P)) {
    for (const d of r.decls) caseDecl(out, f, r, d);
    for (const s of r.selectors.filter((x) => classesOf(x).some((c) => EYEBROW.test(c)))) report(out, f, r.selAt, 'case', `${s}: no eyebrow kicker above a heading; the heading says it`);
  }
  for (const f of P.markup) for (const a of classAttrs(f)) for (const n of a.names.filter((x) => EYEBROW.test(x))) report(out, f, a.index, 'case', `class "${n}": no eyebrow kicker above a heading; the heading says it`);
  return out;
}

// ---------- [cursor] pointer on clickable controls, not-allowed on disabled ----------

const DISABLED_SEL = /:disabled|\[disabled\]|\[aria-disabled(?:=["']?true["']?)?\]|\.is-disabled/;
const cursorOf = (r) => declOf(r, 'cursor')?.value;
const isDisabledSel = (s) => DISABLED_SEL.test(noNot(s));

const DISABLED_CURSORS = [CONFIG.disabledCursor, 'default'];
function disabledCursors(out, rules) {
  for (const { f, r } of rules) {
    const c = declOf(r, 'cursor');
    // default is the documented alternative a project may choose (docs/02 §1); pointer, wait or text is not.
    if (c && !DISABLED_CURSORS.includes(c.value) && r.selectors.every(isDisabledSel)) report(out, f, c.at, 'cursor', `${r.selector} cursor: ${c.value}: a disabled control shows cursor: ${CONFIG.disabledCursor}`);
  }
}

export function cursors(P) {
  const out = [];
  const rules = allRules(P);
  disabledCursors(out, rules);
  const globalPointer = rules.some(({ r }) => r.selectors.some(isGlobalButton) && cursorOf(r) === 'pointer');
  const settles = (r) => cursorOf(r) && cursorOf(r) !== 'pointer';
  const globalDisabled = rules.some(({ r }) => r.selectors.some((s) => !s.includes('.') && isDisabledSel(s)) && settles(r));
  const lists = classLists(P);
  for (const cls of buttonClasses(rules).filter((c) => !isModifier(lists, c))) {
    const own = rulesWithClass(rules, cls);
    const pointer = own.some(({ r }) => cursorOf(r) === 'pointer');
    if (!pointer && !globalPointer && !CONFIG.nativeCursor) report(out, own[0].f, own[0].r.selAt, 'cursor', `.${cls}: a clickable control shows cursor: pointer`);
    const disabled = own.filter(({ r }) => r.selectors.some((s) => hasClass(s, cls) && isDisabledSel(s)));
    if (pointer && disabled.length && !globalDisabled && !disabled.some(({ r }) => settles(r))) report(out, disabled[0].f, disabled[0].r.selAt, 'cursor', `.${cls} disabled still shows the pointer: cursor: ${CONFIG.disabledCursor}`);
  }
  return out;
}

// ---------- press handlers: where a gesture starts ----------
// A drag is judged from the handler that starts it, never from names that merely appear in a file
// (a stopPropagation on press, a hover read-out on move, a type declaration, a hook passing props on).

const NOT_CALLS = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'typeof', 'new']);
/** `text` plus the bodies of the functions it calls, defined in the same file, `depth` levels down. */
function expand(c, text, depth = 2) {
  if (depth <= 0 || !text) return text;
  const names = [...new Set([...text.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1]).filter((n) => !NOT_CALLS.has(n)))];
  return [text, ...names.map((n) => expand(c, bodyOf(c, n), depth - 1))].join('\n');
}
/** The source behind a handler expression: an inline function, or the function a name points at. */
const handlerText = (c, expr) => {
  const e = expr.trim();
  return expand(c, /^[\w$.]+$/.test(e) ? bodyOf(c, e.split('.').at(-1)) : e);
};
/** The expression starting at `i`, up to a `,` `;` or closing bracket at its own depth. */
function exprAt(s, i) {
  let depth = 0;
  for (let k = i; k < s.length; k++) {
    if ('([{'.includes(s[k])) depth++;
    else if (')]}'.includes(s[k]) && depth-- === 0) return s.slice(i, k);
    else if (depth === 0 && (s[k] === ',' || s[k] === ';')) return s.slice(i, k);
  }
  return s.slice(i);
}
/** Handlers registered for one of `types` (DOM names, e.g. pointerdown): addEventListener or an
 *  on(el, type, ...) helper, a JSX prop or object key (onPointerDown), or a function named for it. */
export function handlersOf(f, types) {
  const c = f.clean;
  const jsx = types.map((t) => `on${t.replace(/^(pointer|mouse|touch)(\w)/, (_, a, b) => a[0].toUpperCase() + a.slice(1) + b.toUpperCase())}`);
  const out = [];
  for (const m of c.matchAll(new RegExp(`['"](${types.join('|')})['"]`, 'g'))) {
    const open = openOf(c, m.index);
    if (open < 0 || !/\b(?:addEventListener|on)\s*$/.test(c.slice(Math.max(0, open - 20), open))) continue;
    const args = splitTop(c.slice(open + 1, closeParen(c, open)), ',');
    const fn = args.slice(args.findIndex((a) => /^['"]/.test(a) && a.includes(m[1])) + 1).find((a) => !/^['"]/.test(a));
    if (fn) out.push({ index: m.index, text: handlerText(c, fn) });
  }
  for (const m of c.matchAll(new RegExp(`\\b(${jsx.join('|')})\\s*(=\\s*\\{|:)`, 'g'))) {
    const at = m.index + m[0].length;
    const e = m[2] === ':' ? exprAt(c, at) : c.slice(at, closeParen(c, at - 1, '{', '}'));
    if (!/^\s*[A-Z]\w*(?:<[^>]*>)?\s*[;,]?\s*$/.test(e)) out.push({ index: m.index, text: handlerText(c, e) }); // `onPointerDown: Handler;` is a type
  }
  for (const m of c.matchAll(new RegExp(`(?:function\\s+|(?:const|let|var)\\s+)((?:on|handle)\\w*(?:${jsx.map((j) => j.slice(2)).join('|')}))\\b`, 'g'))) out.push({ index: m.index, text: expand(c, bodyOf(c, m[1])) });
  return out;
}

// ---------- [pointer-events] drags use Pointer Events, mouse events only for hover ----------

const MOVE_LISTENER = /addEventListener\(\s*['"](mousemove|touchmove)['"]/;
// Touch handlers that feed a long-press timer cancel it on move; that is no drag.
const LONG_PRESS = /long-?press/i;

export function pointerEvents(P) {
  const out = [];
  for (const f of P.script) {
    for (const h of handlersOf(f, ['mousedown', 'touchstart'])) {
      const m = h.text.match(MOVE_LISTENER);
      if (m) report(out, f, h.index, 'pointer-events', `a press that listens for ${m[1]} is a drag: use Pointer Events (pointerdown/move/up/cancel); mouse events only for simple hover`);
    }
    for (const { m, tag } of P.markup.includes(f) ? tags(f, '[A-Za-z][A-Za-z0-9_.]*') : []) {
      const move = tag.match(/\son((?:Mouse|Touch)Move)\s*=\s*\{([^}]*)\}/);
      // Press, move and release on one element is a drag; a move beside a press alone may be a hover.
      if (move && /\son(?:MouseDown|TouchStart)\s*=/.test(tag) && /\son(?:MouseUp|TouchEnd)\s*=/.test(tag) && !LONG_PRESS.test(move[2])) report(out, f, m.index, 'pointer-events', `<${m[1]}> drags with on${move[1]}: use onPointerDown/Move/Up/Cancel; mouse events only for simple hover`);
    }
  }
  return [...new Set(out)];
}

// ---------- [drag] capture or window listeners; cancel and lost capture abort the drag ----------

const has = (f, re) => re.test(f.clean);

const cleansUp = (f) => has(f, /removeEventListener\(\s*['"]pointermove['"]/) && has(f, /pointercancel/) && has(f, /['"]blur['"]/);
/** `f` and the files that use it (they import its module, and so on up): a hook hands its handlers
 *  to the component that calls it, and that component wires cancel and lost capture (two hooks in
 *  an app were flagged while the components that use them wired both, 25 Nov 2026). */
function withUsers(P, f) {
  const out = [f];
  const seen = new Set(out);
  for (let i = 0; i < out.length; i++) {
    const base = out[i].file.split(/[\\/]/).pop().replace(/\.\w+$/, '');
    const imported = new RegExp(`from\\s*['"][^'"\\n]*/${esc(base)}(?:\\.\\w+)?['"]`);
    for (const g of P.script) {
      if (seen.has(g) || !imported.test(g.clean)) continue;
      seen.add(g);
      out.push(g);
    }
  }
  return out;
}
function dragFaults(P, f, text) {
  const captured = /setPointerCapture/.test(text);
  const windowed = /addEventListener\(\s*['"]pointermove['"]/.test(text) && /\b(?:window|document|doc|win)\b/.test(text);
  const wired = (re) => withUsers(P, f).some((g) => has(g, re));
  const faults = [];
  if (captured && !wired(/pointercancel|onPointerCancel/)) faults.push('a drag handles pointercancel exactly like an aborted drag');
  if (captured && !wired(/lostpointercapture|onLostPointerCapture/)) faults.push('a captured drag handles lostpointercapture exactly like an aborted drag');
  if (windowed && !captured && !cleansUp(f)) faults.push('a drag on window listeners removes them on up, pointercancel, blur and unmount (or calls setPointerCapture on down)');
  return faults;
}

export function drags(P) {
  const out = [];
  for (const f of P.script) for (const h of handlersOf(f, ['pointerdown'])) for (const msg of dragFaults(P, f, h.text)) report(out, f, h.index, 'drag', msg);
  return [...new Set(out)];
}

// ---------- [wheel] deltaMode first, exponential zoom, non-passive when it prevents ----------

/** The source of a function named `name` in `c` (its declaration up to the end of its body). */
export function bodyOf(c, name) {
  const m = new RegExp(`(?:function\\s+${esc(name)}\\s*\\(|(?:const|let|var)\\s+${esc(name)}\\s*=|(?<![\\w.])${esc(name)}\\s*\\([^)]*\\)\\s*\\{)`).exec(c);
  if (!m) return '';
  const nl = c.indexOf('\n', m.index);
  const line = c.slice(m.index, nl < 0 ? c.length : nl);
  if (/=>\s*[^\s{]/.test(line)) return line;
  const open = c.indexOf('{', m.index);
  return open < 0 ? line : c.slice(m.index, closeParen(c, open, '{', '}') + 1);
}
const resolveArg = (c, a, re) => (/^[\w$.]+$/.test(a) ? (re === 'fn' ? bodyOf(c, a.split('.').at(-1)) : (new RegExp(`(?:const|let|var)\\s+${esc(a)}\\s*=\\s*\\{[^}]*\\}`).exec(c)?.[0] ?? '')) : a);

/** Index of the `(` that opens the call around index `i`, or -1. */
function openOf(s, i) {
  let depth = 0;
  for (let k = i - 1; k >= 0; k--) {
    if (s[k] === ')') depth++;
    else if (s[k] === '(' && depth-- === 0) return k;
  }
  return -1;
}
function wheelCalls(out, f) {
  for (const m of f.clean.matchAll(/['"]wheel['"]/g)) {
    const open = openOf(f.clean, m.index);
    if (open < 0 || !/\b(?:addEventListener|on)\s*$/.test(f.clean.slice(Math.max(0, open - 20), open))) continue;
    const args = splitTop(f.clean.slice(open + 1, closeParen(f.clean, open)), ',');
    const after = args.slice(args.findIndex((a) => /^['"]wheel['"]$/.test(a)) + 1);
    const prevents = after.some((a) => /preventDefault/.test(resolveArg(f.clean, a, 'fn')));
    if (prevents && !after.some((a) => /passive\s*:\s*false/.test(resolveArg(f.clean, a, 'obj')))) report(out, f, m.index, 'wheel', 'a wheel listener that calls preventDefault is attached with { passive: false }');
  }
  for (const m of f.clean.matchAll(/\bonWheel(?:Capture)?\s*=\s*\{/g)) {
    const open = m.index + m[0].length - 1;
    const expr = f.clean.slice(open + 1, closeParen(f.clean, open, '{', '}')).trim();
    if (/preventDefault/.test(resolveArg(f.clean, expr, 'fn'))) report(out, f, m.index, 'wheel', 'onWheel is passive, so preventDefault does nothing: attach addEventListener("wheel", fn, { passive: false }) by hand');
  }
}
function wheelMaths(out, f) {
  // Only the size of a delta needs deltaMode: a sign test (deltaY < 0, Math.sign) reads the same in every mode.
  const delta = f.clean.search(/[-+*/]=?\s*[\w$.]*\.delta[XY]\b|\.delta[XY]\b\s*[-+*/](?!=)/);
  if (delta >= 0 && /wheel/i.test(f.clean) && !has(f, /deltaMode/)) report(out, f, delta, 'wheel', 'normalise deltaMode first (line x16, page x400) before using deltaY');
  if (/\.delta[XY]\b/.test(f.clean)) for (const m of f.clean.matchAll(/Math\.exp\(/g)) zoomFactor(out, f, m);
}
function zoomFactor(out, f, m) {
  const arg = f.clean.slice(m.index + 9, closeParen(f.clean, m.index + 8));
  // A factor that picks its k by deltaMode is normalising already, so its line-mode k is not judged.
  const k = /delta|(?<![\w$])d[xy](?![\w$])|wheel|scroll/i.test(arg) && !/deltaMode/.test(arg) ? zoomK(f.clean, arg) : null;
  if (k && (Number(k) < 0.0015 || Number(k) > 0.008)) report(out, f, m.index, 'wheel', `zoom factor exp(-deltaY * ${k}): k is 0.0015-0.008`);
}
const NUM = '(\\d*\\.\\d+(?:e-?\\d+)?|\\d+e-\\d+)';
/** The constant k in an exp(-delta * k) argument: a literal, or the const it names. */
function zoomK(c, arg) {
  const ids = arg.match(/(?<![\w.$])[A-Za-z_$][\w$]*(?![\w$(])/g) ?? [];
  return arg.match(new RegExp(`(?<![\\w.])${NUM}`))?.[1] ?? ids.map((id) => new RegExp(`(?:const|let|var)\\s+${esc(id)}\\s*=\\s*${NUM}\\b`).exec(c)?.[1]).find(Boolean);
}

export function wheels(P) {
  const out = [];
  for (const f of P.script) { wheelCalls(out, f); wheelMaths(out, f); }
  return out;
}

// ---------- [touch-action] none only on driven surfaces, manipulation on buttons ----------

const PAGE_ROOT = /^(?:html|body|\*|:root|#root|#app)$/;

export function touchActions(P) {
  const out = [];
  const rules = allRules(P);
  for (const { f, r } of rules) {
    const d = declOf(r, 'touch-action');
    if (!d || !/none|pan-|pinch-zoom/.test(d.value)) continue;
    for (const s of r.selectors.filter((x) => PAGE_ROOT.test(lastCompound(x)) || classesOf(lastCompound(x)).some((c) => BUTTON_CLASS.test(c)))) report(out, f, d.at, 'touch-action', `${s} touch-action: ${d.value}: none or pan-y only on a surface the app drives itself; buttons take manipulation`);
  }
  const manip = ({ r }) => declOf(r, 'touch-action')?.value === 'manipulation';
  const global = rules.some((x) => manip(x) && x.r.selectors.some(isGlobalButton));
  const lists = classLists(P);
  for (const cls of global ? [] : buttonClasses(rules).filter((c) => !isModifier(lists, c))) {
    const own = rulesWithClass(rules, cls);
    if (!own.some(manip)) report(out, own[0].f, own[0].r.selAt, 'touch-action', `.${cls}: a button takes touch-action: manipulation`);
  }
  return out;
}

// ---------- [user-select] none on the canvas or app area only, inputs opt back in ----------

// The app root holds the fields, so none there needs them to opt back in; a canvas or stage seldom
// holds a field, and whether one does is not readable from the selector.
const APP_AREA = /^(?:\.(?:app|shell|app-shell|layout)|#(?:root|app))$/i;

export function userSelects(P) {
  const out = [];
  const rules = allRules(P);
  const sel = (r) => r.decls.find((d) => /^(?:-webkit-)?user-select$/.test(d.prop));
  const optIn = rules.some(({ r }) => /^(?:text|auto|all|contain)$/.test(sel(r)?.value ?? '') && r.selectors.some((s) => /\b(?:input|textarea)\b|contenteditable/.test(s)));
  for (const { f, r } of rules) {
    const d = sel(r);
    if (d?.value !== 'none') continue;
    for (const s of r.selectors) {
      const last = lastCompound(s);
      if (/^(?:html|body|\*|:root)$/.test(last)) report(out, f, d.at, 'user-select', `${s} user-select: none: only on the canvas or app area, never the whole page`);
      else if (APP_AREA.test(last) && !optIn) report(out, f, d.at, 'user-select', `${s} user-select: none: inputs inside opt back in (input, textarea, [contenteditable] { user-select: text })`);
    }
  }
  return out;
}

// ---------- the tests ----------

const read = (f) => { try { return readFileSync(join(CONFIG.srcDir, f), 'utf8'); } catch { return ''; } };
// AUDIT_FILES (set by an audit): a text file with one project-relative path a line, the tracked
// files minus vendored folders and minified files, under AUDIT_ROOT (default: the working folder).
// When set, only those files are read.
const pathKey = (p) => { const k = resolve(p).replace(/\\/g, '/'); return process.platform === 'win32' ? k.toLowerCase() : k; };
const AUDIT = process.env.AUDIT_FILES && new Set(readFileSync(process.env.AUDIT_FILES, 'utf8').split(/\r?\n/)
  .map((l) => l.trim()).filter(Boolean).map((l) => pathKey(join(process.env.AUDIT_ROOT || process.cwd(), l))));
const audited = (f) => !AUDIT || AUDIT.has(pathKey(join(CONFIG.srcDir, f)));
const SOURCE = walk(CONFIG.srcDir).filter((f) => (KIND.css.test(f) || KIND.code.test(f) || KIND.markup.test(f)) && audited(f));
const generated = (text) => text.split('\n').some((l) => l.length > CONFIG.generatedLine);
const P = project(SOURCE.map((file) => ({ file, text: read(file) })).filter(({ text }) => !generated(text)));
const bad = (list) => assert.deepEqual(list, []);

test('[palette-layers] with a palette, components read role tokens and invented shades are marked derived', () => bad(paletteLayers(P)));
test('[state-tint] hover and selected states are tints of tokens, never new solid colours', () => bad(stateTints(P)));
test('[flat] shadows only on things that float', () => bad(flatSurfaces(P)));
test('[theme-switch] the theme sits on <html>, starts from prefers-color-scheme and is persisted', () => bad(themeSwitch(P)));
test('[on-accent] text on an accent fill uses --on-accent, also when a hover sets the fill', () => bad(onAccent(P)));
test('[fonts] one UI family and one mono, no runtime font CDN', () => bad(fonts(P)));
test('[spacing] spacing from rem tokens on 4px steps; radius from role tokens in range', () => bad(spacing(P)));
test('[control-height] control heights 24/28/32/36, inputs match buttons, icon buttons square and >= 28px', () => bad(controlHeights(P)));
test('[clickable] clickable things are buttons; icon-only buttons carry aria-label', () => bad(clickables(P)));
test('[z-bands] z-index comes from named band tokens with distinct values', () => bad(zBands(P)));
test('[scroll-gutter] panels that can scroll keep scrollbar-gutter: stable', () => bad(scrollGutters(P)));
test('[img-size] images carry width and height', () => bad(imageSizes(P)));
test('[scrollbar-icon] thin 8px scrollbars with a transparent track and pill thumb; icons 14-16px in controls', () => bad(scrollbarsAndIcons(P)));
test('[case] sentence case, no eyebrow kickers, italics and mono only where they carry meaning', () => bad(caseRules(P)));
test('[cursor] pointer on clickable controls, not-allowed on disabled ones', () => bad(cursors(P)));
test('[pointer-events] drags use Pointer Events, not mouse or touch events', () => bad(pointerEvents(P)));
test('[drag] a drag captures the pointer (or cleans up window listeners) and treats cancel and lost capture as an abort', () => bad(drags(P)));
test('[wheel] wheel code normalises deltaMode, zooms with exp(-deltaY * k), and prevents only when non-passive', () => bad(wheels(P)));
test('[touch-action] touch-action none only on driven surfaces, manipulation on buttons', () => bad(touchActions(P)));
test('[user-select] user-select: none on the canvas or app area only, inputs opt back in', () => bad(userSelects(P)));

const run = (check, files) => check(project(Object.entries(files).map(([file, text]) => ({ file, text })))).map((x) => x.replace(/^\S+:\d+ /, ''));
const fails = (check, files) => assert.ok(run(check, files).length > 0, `expected a finding from ${check.name}`);
const passes = (check, files) => assert.deepEqual(run(check, files), []);

function selfTest1() {
  fails(paletteLayers, { 't.css': ':root { --palette-blue: #36f; --accent: var(--palette-blue); --hover: #eef; }\n.a { color: var(--palette-blue); }' });
  passes(paletteLayers, { 't.css': ':root { --palette-blue: #36f; --accent: var(--palette-blue);\n  --accent-deep: #24c; /* derived: 7.1:1 on --bg */ }\n.a { color: var(--accent); }' });
  fails(stateTints, { 't.css': '@media (hover: hover) { .row:hover { background: #f4f4f4; } }' });
  fails(stateTints, { 't.css': ':root { --hover: #eeeeee; }' });
  passes(stateTints, { 't.css': ':root { --hover: color-mix(in srgb, var(--ink) 5%, transparent); }\n.row[aria-selected="true"] { background: var(--accent-soft); border-color: color-mix(in srgb, black 10%, transparent); }' });
  fails(flatSurfaces, { 't.css': '.btn { box-shadow: 0 4px 12px rgb(0 0 0 / .1); }\n@media (hover: hover) { .chip:hover { box-shadow: var(--shadow-menu); } }' });
  passes(flatSurfaces, { 't.css': '.menu { box-shadow: var(--shadow-menu); }\n.card[data-dragging] { box-shadow: var(--shadow-menu); }\n.btn:focus-visible { box-shadow: 0 0 0 2px var(--ring); }\n.tab { box-shadow: inset 0 -2px 0 var(--accent); }' });
  fails(themeSwitch, { 't.js': "document.body.dataset.theme = 'dark';" });
  fails(themeSwitch, { 't.js': "document.documentElement.dataset.theme = 'dark';" });
  passes(themeSwitch, { 't.js': "const os = matchMedia('(prefers-color-scheme: dark)');\nfunction set(theme) { document.documentElement.dataset.theme = theme; try { localStorage.setItem('theme', theme); } catch {} }" });
  fails(onAccent, { 't.css': '.btn--primary { background: var(--accent); color: var(--ink); }' });
  fails(onAccent, { 't.css': '.ghost { color: var(--accent); }\n@media (hover: hover) { .ghost:hover { background: var(--accent); } }' });
  passes(onAccent, { 't.css': '.btn--primary { background: var(--accent); color: var(--on-accent); }\n@media (hover: hover) { .btn--primary:hover:not(:disabled) { background: var(--accent-hover); } }\n.switch__track[aria-checked="true"] { background: var(--accent); }' });
  fails(fonts, { 't.css': '@import url("https://fonts.googleapis.com/css2?family=Inter");' });
  fails(fonts, { 't.css': ':root { --font-sans: Inter, system-ui, sans-serif; }\n.title { font-family: Georgia, serif; }' });
  passes(fonts, { 't.css': ':root { --font-sans: system-ui, sans-serif; --font-mono: ui-monospace, monospace; }\n.t { font: 600 16px/24px var(--font-sans); font-family: inherit; }\ncode { font-family: var(--font-mono); }' });
  fails(spacing, { 't.css': '.a { padding: 6px 10px; }' });
  fails(spacing, { 't.css': ':root { --space-3: 8px; --radius-container: 20px; }\n.b { border-radius: 12px; }' });
  passes(spacing, { 't.css': ':root { --space-3: 0.5rem; --radius-element: 6px; --radius-container: var(--radius-lg); --radius-lg: 10px; }\n.a { padding: 0 var(--space-3); margin: -1px; gap: calc(var(--space-2) + 16px); border-radius: var(--radius-element); }' });
  fails(controlHeights, { 't.css': ':root { --control-h: 30px; }' });
  fails(controlHeights, { 't.css': '.icon-button { width: 24px; height: 24px; }\n.btn { height: 32px; }\n.field { height: 36px; }' });
  passes(controlHeights, { 't.css': ':root { --control-h: 32px; --control-h-sm: 28px; }\n.btn { height: var(--control-h); }\n.field { height: var(--control-h); }\n.icon-button--sm { width: var(--control-h-sm); height: var(--control-h-sm); }\n.icon-button__count { width: 16px; height: 16px; }' });
  fails(clickables, { 't.tsx': '<div className="card" onClick={() => open(id)}>Open</div>' });
  fails(clickables, { 't.html': '<button type="button" title="Close"><svg aria-hidden="true"><use href="#x"/></svg></button>' });
  passes(clickables, { 't.tsx': '<button type="button" aria-label="Close" onClick={() => close()}><XIcon /></button>\n<button type="button"><svg /> Save</button>\n<div role="button" tabIndex={0} onClick={go}>Card</div>\n<a href="/x" onClick={track}>Docs</a>' });
  fails(zBands, { 't.css': '.menu { z-index: 1000; }' });
  fails(zBands, { 't.css': ':root { --z-popover: 30; --z-menu: 30; }' });
  passes(zBands, { 't.css': ':root { --z-popover: 30; --z-modal: 50; }\n.menu { z-index: var(--z-popover); }\n.cell::before { z-index: -1; }\n.sticky { z-index: 1; }' });
  fails(scrollGutters, { 't.css': '.side { overflow-y: auto; }' });
  passes(scrollGutters, { 't.css': '.side { overflow-y: auto; scrollbar-gutter: stable; }\n.wrap .side { overflow: auto; }\n.menu { overflow-y: auto; }\n.strip { overflow-x: auto; }\n.chips { overflow: auto; scrollbar-width: none; }' });
  fails(imageSizes, { 't.html': '<img src="a.png" alt="Chart">' });
  passes(imageSizes, { 't.tsx': '<img src={src} alt="" width={64} height={64} />' });
  fails(scrollbarsAndIcons, { 't.css': '::-webkit-scrollbar { width: 12px; }\n::-webkit-scrollbar-track { background: var(--surface); }\n::-webkit-scrollbar-thumb { border-radius: 4px; }\n* { scrollbar-color: var(--thumb) var(--bg); }' });
  fails(scrollbarsAndIcons, { 't.css': '.btn svg { width: 20px; height: 20px; }' });
  passes(scrollbarsAndIcons, { 't.css': '* { scrollbar-width: thin; scrollbar-color: var(--scroll-thumb) transparent; }\n::-webkit-scrollbar { width: 8px; height: 8px; }\n::-webkit-scrollbar-track { background: transparent; }\n::-webkit-scrollbar-thumb { border-radius: var(--radius-full); }\n.btn svg { width: 16px; height: 16px; }\n.rail .icon { width: 20px; }' });
  // A Tailwind thumb rounded by `@apply rounded-full` is a pill (a canvas app audit, 26 Nov 2026).
  passes(scrollbarsAndIcons, { 't.css': '.s::-webkit-scrollbar { width: 8px; }\n.s::-webkit-scrollbar-thumb { @apply bg-slate-300 hover:bg-slate-400 transition-colors rounded-full; }' });
  fails(scrollbarsAndIcons, { 't.css': '.s::-webkit-scrollbar { width: 8px; }\n.s::-webkit-scrollbar-thumb { @apply bg-slate-300 rounded-sm; }' });
  // A `design:` marker on the opening tag, as the other ported checks honour it (a canvas app audit, 26 Nov 2026).
  passes(clickables, { 't.tsx': '<div /* design: wraps the trigger, a <button>; its click bubbles here */ onClick={() => setOpen(!open)} className="cursor-pointer">{children}</div>' });
  passes(clickables, { 't.tsx': '{/* design: the header is the hit area of its chevron button */}\n<div onClick={toggle}>' });
  fails(clickables, { 't.tsx': '{/* not a marker */}\n<div onClick={toggle}>Open</div>' });
  fails(caseRules, { 't.css': '.section-label { text-transform: uppercase; }\n.note { font-style: italic; }\n.card__title { font-family: var(--font-mono); }' });
  fails(caseRules, { 't.tsx': '<p className="eyebrow">New</p><h2>Reports</h2>' });
  passes(caseRules, { 't.css': 'cite, dfn { font-style: italic; }\n.range-value { font: var(--text-meta) var(--font-mono); }\n.code-label { font-family: var(--font-mono); }' });
  fails(cursors, { 't.css': '.btn { height: 32px; }' });
  fails(cursors, { 't.css': '.btn { cursor: pointer; }\n.btn[aria-disabled="true"] { opacity: .45; }\n.chip:disabled { cursor: pointer; }' });
}

function selfTest2() {
  passes(cursors, { 't.css': '.btn { cursor: pointer; }\n.btn:disabled, .btn[aria-disabled="true"] { opacity: .45; cursor: not-allowed; }\n.btn:hover:not(:disabled) { background: var(--hover); }' });
  passes(cursors, { 't.css': '.kit-button { cursor: pointer; }\n.hold-button { position: relative; }', 't.html': '<button class="kit-button hold-button" type="button">Delete</button>' });
  passes(clickables, { 't.html': '<button class="step" type="button" data-nudge="1"><svg aria-hidden="true"></svg></button>' });
  passes(onAccent, { 't.css': '.drop-line { height: 2px; background: var(--accent); }' });
  fails(pointerEvents, { 't.js': "function start(e) { window.addEventListener('mousemove', move); window.addEventListener('mouseup', end); }\nel.addEventListener('mousedown', start);" });
  fails(pointerEvents, { 't.tsx': '<Stage onMouseDown={down} onMouseMove={move} onMouseUp={up} />' });
  // A press that only keeps focus, a hover read-out, a long-press timer, and a handler type.
  passes(pointerEvents, { 't.js': "el.addEventListener('pointerdown', start);\nel.addEventListener('mouseenter', show);\nbtn.addEventListener('mousedown', (e) => e.preventDefault()); // focus stays\nchart.addEventListener('mousemove', readout);", 't.tsx': '<li onMouseMove={onHover} onMouseDown={pick}>Row</li>\n<div onTouchStart={longPress.onTouchStart} onTouchMove={longPress.onTouchMove} />\ntype Props = { onMouseMove: Handler; onMouseDown: Handler };' });
  fails(drags, { 't.js': "function down(e) { window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); }\nel.addEventListener('pointerdown', down);" });
  fails(drags, { 't.js': "el.addEventListener('pointerdown', (e) => el.setPointerCapture(e.pointerId));\nel.addEventListener('pointermove', move);\nel.addEventListener('pointercancel', abort);" });
  fails(drags, { 't.tsx': 'function useGrip() { const onPointerDown = (e) => { e.currentTarget.setPointerCapture(e.pointerId); }; return { onPointerDown, onPointerUp }; }' });
  // A hook's cancel and lost capture are wired by the component that uses it, one file or two up.
  const gripHook = 'export function useGrip() { const onPointerDown = (e) => { e.currentTarget.setPointerCapture(e.pointerId); }; const abort = () => restore(); return { onPointerDown, abort }; }';
  const gripView = "import { useGrip } from './useGrip';\nconst g = useGrip();\n<div onPointerDown={g.onPointerDown} onPointerCancel={g.abort} onLostPointerCapture={g.abort} />";
  passes(drags, { 'useGrip.ts': gripHook, 'Grip.tsx': gripView });
  passes(drags, { 'hooks/useGrip.ts': gripHook, 'useFit.ts': "import { useGrip } from './hooks/useGrip';\nexport const useFit = () => useGrip();", 'Fit.tsx': gripView.replace('./useGrip', '../useFit') });
  fails(drags, { 'useGrip.ts': gripHook, 'Grip.tsx': gripView.replace(' onPointerCancel={g.abort}', '') });
  fails(drags, { 'useGrip.ts': gripHook, 'Other.tsx': '<div onPointerCancel={stop} onLostPointerCapture={stop} />' });
  passes(drags, { 't.js': "el.addEventListener('pointerdown', (e) => el.setPointerCapture(e.pointerId));\nel.addEventListener('pointermove', move);\nel.addEventListener('pointercancel', abort);\nel.addEventListener('lostpointercapture', abort);\ndocument.addEventListener('pointerdown', closeOutside);" });
  // A press that only stops propagation, a hover read-out on move, a type, and props passed on.
  passes(drags, { 't.tsx': '<div onPointerDown={(e) => e.stopPropagation()} onPointerMove={readout} />\ntype Grip = { onPointerDown: ResizeHandler; };\n<Handle onPointerDown={grip.onPointerDown} />', 't.js': "el.addEventListener('pointerdown', down);\nel.addEventListener('pointermove', hover);\nfunction down() { hideTooltip(); }" });
  fails(wheels, { 't.js': "function onWheel(e) { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.05)); }\nel.addEventListener('wheel', onWheel);" });
  fails(wheels, { 't.tsx': '<div onWheel={(e) => { e.preventDefault(); }} />' });
  passes(wheels, { 't.js': "const K = 0.002;\nfunction onWheel(e) { e.preventDefault(); const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1); zoom(Math.exp(-dy * K)); }\nel.addEventListener('wheel', onWheel, { passive: false });\ndoc.addEventListener('wheel', hide, { passive: true });" });
  fails(touchActions, { 't.css': 'body { touch-action: none; }\n.btn { cursor: pointer; }' });
  passes(touchActions, { 't.css': '.btn { touch-action: manipulation; }\n.canvas, .splitter { touch-action: none; }\n.swipe__row { touch-action: pan-y; }' });
  fails(userSelects, { 't.css': 'body { user-select: none; }' });
  fails(userSelects, { 't.css': '.app { user-select: none; }' });
  passes(userSelects, { 't.css': '.app { user-select: none; }\n.app input, .app textarea, [contenteditable] { user-select: text; }\n.btn { user-select: none; }' });
  // False-alarm shapes met in real projects, each left alone.
  passes(clickables, { 't.tsx': [
    '<div className="fixed inset-0 bg-black/50" onClick={onClose} />',
    '<div aria-hidden="true" onClick={close} className="scrim" />',
    '<div className="toolbar" onClick={(e) => e.stopPropagation()}><b>x</b></div>',
    '<div tabIndex={0} aria-label="Card A" onClick={pick}>A</div>',
    '<div ref={ref} {...attributes} {...listeners} onClick={open}>Item</div>',
    '<tr onClick={() => choose(row)}><td><button type="button">Choose</button></td></tr>',
    '<button type="button" onClick={go}><FileName name={file} /></button>',
    '<button type="button" aria-pressed={on}><BoldLabel text="Changes" /></button>',
    '<div ref={stageRef} onClick={chrome.onCanvasClick} style={style}>{layers}</div>',
  ].join('\n') });
  passes(caseRules, { 't.css': '.form-row > span:first-child::first-letter { text-transform: uppercase; }\n.token.comment, .hljs-comment { font-style: italic; }\n.tool-italic { font-style: italic; }\n.al-chip { font-family: var(--font-mono); }', 't.tsx': "<h2 className={`${eyebrow ? 'mt-3' : ''} text-2xl`}>Title</h2>" });
  passes(scrollGutters, { 't.css': '.code-hl, .composer__text, .add-text--pre { overflow: auto; }\nbody { overflow-y: auto; }\n.tool-flyout, .card-pop, .emoji-picker { overflow-y: auto; }\n.draw-toolbar, .rail { overflow-y: auto; }\n.paste-sample { overflow: auto; }' });
  passes(cursors, { 't.css': 'button:disabled { cursor: default; }\n.cd-button { padding: 0 1rem; }\n.wrap .btn { margin: 0; }', 't.css2.css': ':where(button:not(:disabled), [role="button"]) { cursor: pointer; }' });
  passes(controlHeights, { 't.css': '.btn { height: 32px; }\n.rail-btn { height: 40px; }\n.code-input { height: 100%; }\ntextarea.field { height: auto; }\n.field { height: 32px; }' });
  passes(flatSurfaces, { 't.css': '.record-panel { box-shadow: 0 6px 18px rgb(0 0 0 / .12); }\n.rich-toolbar { box-shadow: var(--shadow-menu); }\n.w-card { box-shadow: 0 2px 6px rgb(0 0 0 / .05); }\n.card-pop { box-shadow: var(--shadow-menu); }' });
  passes(fonts, { 't.css': ':root { --font-sans: system-ui, sans-serif; --font-mono: ui-monospace, Consolas, monospace; }\n.emoji { font-family: "Segoe UI Emoji", "Apple Color Emoji", sans-serif; }\n.glyph { font-family: "Segoe UI Symbol", sans-serif; }\n.code { font: 13px/1.7 monospace; }' });
}

function selfTest3() {
  passes(onAccent, { 't.css': '.fetch-chip { padding: 0; background: var(--accent); }\n.fetch-chip:hover { background: var(--accent-hover); }\n.btn.primary { background: var(--accent); color: var(--accent-fg); }' });
  passes(themeSwitch, { 't.js': "const dark = matchMedia('(prefers-color-scheme: dark)');\nconst apply = () => document.documentElement.classList.toggle('dark', dark.matches);" });
  passes(userSelects, { 't.css': '.canvas, .stage { user-select: none; }\n.editor-resizer { user-select: none; }' });
  passes(imageSizes, { 't.tsx': '<img src={shot.url} alt="Captured photo" />\n<img {...rest} alt="" src={url} />' });
  passes(wheels, { 't.js': "el.addEventListener('wheel', (e) => { const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)); zoom(f); }, { passive: true });\nnum.addEventListener('wheel', (e) => step(e.deltaY < 0 ? 1 : -1), { passive: true });" });
  passes(zBands, { 't.tsx': '<Node style={{ zIndex: 10 + order }} />', 't.js': "host.style.cssText = 'position:fixed;z-index:2147483647';" });
  // Tailwind class strings: a literal layer fails, a band or a local 0-2 passes, cn() and cva() strings are read.
  fails(zBands, { 't.tsx': '<div className="fixed inset-0 z-50" />' });
  fails(zBands, { 't.tsx': "<div className={cn('absolute', open && 'md:z-[999]')} />" });
  fails(zBands, { 't.ts': "const menu = cva('rounded-md', { variants: { lift: { on: 'z-40' } } });" });
  passes(zBands, { 't.tsx': '<div className="relative z-10 z-(--z-popover) z-[var(--z-modal)] z-popover" />\n<i className="z-1" />'.replace('z-10 ', '') });
  passes(zBands, { 't.tsx': '<div className="fixed z-50" /> {/* ui-rules: the embed host sets its own layers */}' });
  passes(scrollbarsAndIcons, { 't.css': '::-webkit-scrollbar { width: 8px; }\n::-webkit-scrollbar-thumb { border-radius: 10px; }' });
  passes(scrollbarsAndIcons, { 't.css': '.rail-btn > svg { width: 20px; height: 20px; }\n.gallery-items > button > svg { width: 25px; }' });
  // A waiver on the line, or in a comment on the line above, and the tests and comments left out.
  passes(zBands, { 't.css': '.menu { z-index: 1000; /* ui-rules: sits over a third-party map widget */ }\n/* ui-rules: the embed sets its own layers */\n.embed { z-index: 500; }\n/* z-index: 900 in a comment */' });
  passes(pointerEvents, { 't.js': "// el.addEventListener('mousedown', a); el.addEventListener('mousemove', b);\nconst url = 'https://example.com//mousemove';" });
  assert.ok(IS_TEST.test('src/tests/a.css') && IS_TEST.test('src/a.test.tsx') && !IS_TEST.test('src/latest.css'));
  assert.deepEqual(baseOf('.btn--primary:hover:not(:disabled, [aria-disabled="true"])'), '.btn--primary');
  assert.deepEqual(lastCompound('.a > .b:has(> .c) .d[x="1 2"]'), '.d[x="1 2"]');
}

test('each UI rule catches its case and leaves the right form alone (the check itself works)', () => {
  selfTest1();
  selfTest2();
  selfTest3();
});
