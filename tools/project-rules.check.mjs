// Project rules that reading the repo can hold, as a dependency-free node:test: CI triggers and
// pinned actions, lockfiles, ignored local files, CDN pins, blocked ports, extension host
// permissions, and the PowerShell file-writing and zipping traps (rules/core.md, testing.md,
// security.md, rules/stack/node.md, powershell.md, extension.md).
// Copy to tests/, run with `node --test tests/project-rules.test.mjs` (PROJECT_RULES_ROOT=path
// checks another folder; `node sync/audit.mjs` in CommonShared does that). Read-only: it reads
// files and runs read-only git commands. A line that is right as it is carries
// `project-rules: <why>`, and the reason is reviewed like a waiver.
// Each test name starts with its [tag]; sync/rule-checks.json points each rule at its tag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';

const CONFIG = {
  root: process.env.PROJECT_RULES_ROOT || join(import.meta.dirname, '..'),
  skip: /(^|\/)(node_modules|dist|build|vendor|\.venv|venv|coverage|release|\.git)\//,
};

const WAIVED = /project-rules:/;
const git = (...args) => {
  try { return execFileSync('git', ['-C', CONFIG.root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }); } catch { return null; }
};
const IS_GIT = git('rev-parse', '--is-inside-work-tree')?.trim() === 'true';

function walk(dir, rel = '') {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (CONFIG.skip.test(`${r}/`)) continue;
    if (e.isDirectory()) out.push(...walk(join(dir, e.name), r));
    else out.push(r);
  }
  return out;
}

// AUDIT_FILES (set by an audit): a text file with one project-relative path a line, the tracked
// files minus vendored folders and minified files. When set, only those files are read.
const AUDIT = process.env.AUDIT_FILES ? readFileSync(process.env.AUDIT_FILES, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : null;
/** The project's files: the audit's list, else git-tracked (and new, unignored) ones, else every file present. */
const FILES = (AUDIT ?? (IS_GIT ? git('ls-files', '-co', '--exclude-standard').split('\n').filter(Boolean) : walk(CONFIG.root)))
  .map((f) => f.replace(/\\/g, '/')).filter((f) => !CONFIG.skip.test(f) && existsSync(join(CONFIG.root, f)));
const TEXT = new Map();
/** A project file's text, read once and shared by every rule ('' when it cannot be read). */
const read = (f) => {
  if (!TEXT.has(f)) { try { TEXT.set(f, readFileSync(join(CONFIG.root, f), 'utf8')); } catch { TEXT.set(f, ''); } }
  return TEXT.get(f);
};
/** A minified or generated bundle (a line over 1000 characters): no rule reads it as source. */
const bundled = (f) => read(f).split('\n').some((l) => l.length > 1000);
// Tests hold the wrong forms on purpose (a blocked port to force a failure, a banned call in a
// self-test), so the content checks leave them out.
// `.check.mjs`: the new-project scaffold's name for a copy-in test where Vitest would pick up a
// *.test.mjs; a new React project failed five rules on its own copies' fixtures (26 Nov 2026).
const IS_TEST = /(^|\/)(tests?|__tests__)\/|\.(test|spec|check)\.|(^|\/)test_[^/]+$|\.Tests\.ps1$/i;
const only = (re) => FILES.filter((f) => re.test(f) && !IS_TEST.test(f));
// A detector spells what it detects: in a guard, lint or check file (by its name), a line that
// holds a regex literal or a pattern string (new RegExp, re.compile, -match '…', [regex]) is the
// guard, not a use. A release lint's `-match 'Compress-Archive'` was a finding (a test audit, 24 Nov 2026).
const GUARD_FILE = /(guard|lint|detect|scan|saniti[sz]|validat|policy|audit|hooks?|checks?|rules?)[^/\\]*$/i;
const PATTERN_LINE = /(^|[=(,:!&|?[\s])\/(?![/*\s])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[dgimsuyv]*(?=\s*[.,;)\]}:]|\s*$)|\bnew\s+RegExp\s*\(|\bre\.(?:compile|search|match|fullmatch|sub|findall)\s*\(|\[regex\]|\s-[ic]?(?:match|replace|split)\s+['"]/i;
export const detectorLine = (file, line) => GUARD_FILE.test(file) && PATTERN_LINE.test(line);
/** "file:line text" for each line of each file that matches, skipping waived lines and a guard's patterns. */
function grep(files, find, text = read) {
  return files.flatMap((f) => text(f).split('\n').flatMap((l, i) => (!WAIVED.test(l) && find(l) && !detectorLine(f, l) ? [`${f}:${i + 1} ${l.trim().slice(0, 120)}`] : [])));
}

// ---------- GitHub Actions ----------

/** `uses:` lines that are not a full commit SHA, or a SHA without its tag in a trailing comment. */
export function unpinnedActions(text) {
  const out = [];
  text.split('\n').forEach((l, i) => {
    const m = l.match(/^\s*-?\s*uses:\s*["']?([^\s"'#]+)["']?\s*(#.*)?$/);
    if (!m || WAIVED.test(l) || /^(\.\/|docker:\/\/)/.test(m[1])) return;
    const ref = m[1].split('@')[1] ?? '';
    if (!/^[0-9a-f]{40}$/.test(ref)) out.push(`${i + 1} ${m[1]}: pin by commit SHA (gh api repos/<owner>/<repo>/commits/<tag>)`);
    else if (!m[2]) out.push(`${i + 1} ${m[1]}: keep the tag in a trailing comment`);
  });
  return out;
}

const RUNS_TESTS = /\b(npm (run )?test|npm run (check|verify)|node --test|vitest|jest|pytest|unittest|Invoke-Pester|dotnet test|go test|cargo test)\b/;

/** What a workflow that runs the tests lacks: push and pull_request, a markdown skip, cancel-in-progress. */
export function ciGaps(text) {
  if (!RUNS_TESTS.test(text)) return [];
  const on = (text.match(/^on:[\s\S]*?(?=^\S)/m) ?? [text.match(/^on:.*$/m)?.[0] ?? ''])[0];
  // A release workflow: pushed tags only (no branches, no pull_request), maybe by hand too. It
  // reruns the tests as its gate; the CI workflow is the one held to these triggers (an extension's
  // tag-triggered build-and-release, a test audit, 26 Nov 2026).
  if (/^\s+tags:/m.test(on) && !/^\s+branches(-ignore)?:/m.test(on) && !/\bpull_request\b/.test(on)) return [];
  const gaps = [];
  if (!/\bpush\b/.test(on) || !/\bpull_request\b/.test(on)) gaps.push(['push', 'runs on push and pull_request']);
  // A markdown skip is `paths-ignore` with a .md pattern, or a `paths:` list that negates one
  // ('!**/*.md'): GitHub allows only one of the two per event, and a project that must still run
  // on one markdown file (a changelog the app reads) needs the negated form (a test audit, 25 Nov 2026).
  const skipsMarkdown = /paths-ignore:[\s\S]*?\.md\b/.test(on) || /paths:[\s\S]*?['"]?!\S*\.md\b/.test(on);
  if (/\bpush\b/.test(on) && !skipsMarkdown) gaps.push(['markdown', 'skips markdown-only changes (paths-ignore: ["**.md"], or a paths: list with "!**/*.md")']);
  if (!/^concurrency:[\s\S]*?cancel-in-progress:\s*true/m.test(text)) gaps.push(['concurrency', 'concurrency with cancel-in-progress: true']);
  // A gap that is right for this workflow is waived by a `project-rules:` comment naming its key word.
  const waived = text.split('\n').filter((l) => WAIVED.test(l)).join(' ');
  return gaps.filter(([key]) => !waived.includes(key)).map(([, gap]) => gap);
}

// ---------- Node ----------

const LOCKS = ['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb'];

/** Folders with a package.json that has dependencies but no lockfile next to it. */
export function missingLocks(files, readFile = read) {
  return files.filter((f) => /(^|\/)package\.json$/.test(f)).filter((f) => {
    const dir = f.replace(/package\.json$/, '');
    const pkg = (() => { try { return JSON.parse(readFile(f)); } catch { return {}; } })();
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).length;
    // A starter template (its name still a double-brace placeholder) gets its lockfile on its first install.
    return deps > 0 && !/\{\{/.test(pkg.name ?? '') && !LOCKS.some((l) => files.includes(dir + l)) && !files.some((x) => LOCKS.includes(x));
  });
}

/** `npm install` (not -g, not a named package) in CI, where `npm ci` installs the lockfile. */
export const npmInstall = (l) => /\bnpm (install|i)\b(?!\s+(-g|--global)\b)(?!\s+[@\w])\s*($|&&|;|\|)/.test(l.replace(/#.*$/, ''));

// ---------- the web ----------

const CDN = /https:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh|cdn\.skypack\.dev|code\.jquery\.com|ajax\.googleapis\.com|stackpath\.bootstrapcdn\.com|cdn\.tailwindcss\.com)\/[^\s"'`)]*/;
const EXACT = /(@|\/)v?\d+\.\d+\.\d+([-+.][\w.]+)?(\/|$|\?)/;

/** A <script src> or stylesheet <link> on a CDN without an exact version, or without integrity. */
export function cdnFaults(text) {
  const out = [];
  for (const m of text.matchAll(/<(script|link)\b[^>]*>/gi)) {
    const url = m[0].match(CDN)?.[0];
    if (!url || WAIVED.test(m[0]) || (m[1].toLowerCase() === 'link' && !/rel=["']?(stylesheet|modulepreload)/i.test(m[0]))) continue;
    const line = text.slice(0, m.index).split('\n').length;
    if (/@latest\b/.test(url) || !EXACT.test(url)) out.push(`${line} ${url}: an exact version, never @latest or a range`);
    if (!/\bintegrity=/.test(m[0])) out.push(`${line} ${url}: add integrity="sha384-…" and crossorigin="anonymous"`);
  }
  return out;
}

// The Fetch spec's bad ports: a browser refuses to load a page from these.
export const BAD_PORTS = new Set([1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102,
  103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530,
  531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061,
  6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);

/** Ports a page or server is set to listen on or be opened at that browsers block. */
export function badPorts(line) {
  const found = [...line.matchAll(/(?:--port[= ]|\bPORT=|\blisten\(\s*|(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]):|\bport:\s*)(\d{1,5})\b/g)].map((m) => Number(m[1]));
  return found.filter((p) => BAD_PORTS.has(p));
}

// ---------- extensions ----------

const ALL_HOSTS = /^(<all_urls>|\*:\/\/\*\/\*|https?:\/\/\*\/\*|\*:\/\/\*\/)$/;

/** Host-wide grants in an MV3 manifest. Granted at install (host_permissions, permissions), no
 *  pattern may cover every site. An optional ceiling may (each origin is then asked for at run
 *  time with chrome.permissions.request), except <all_urls>. */
export function hostWide(manifest) {
  if (manifest.manifest_version !== 3) return [];
  const granted = ['host_permissions', 'permissions'].flatMap((k) => (manifest[k] ?? []).filter((p) => ALL_HOSTS.test(p)).map((p) => `${k}: ${p}`));
  const optional = (manifest.optional_host_permissions ?? []).filter((p) => p === '<all_urls>').map((p) => `optional_host_permissions: ${p}`);
  return [...granted, ...optional];
}

// ---------- PowerShell ----------

const PS = /\.(ps1|psm1|psd1)$/i;
const code = (l) => !/^\s*#/.test(l);
/** A zip written with backslash entries (Compress-Archive, ZipFile CreateFromDirectory). */
export const backslashZip = (l) => code(l) && /\bCompress-Archive\b|ZipFile\]::CreateFromDirectory\b/i.test(l);
/** A text write with a BOM (5.1 -Encoding utf8) or in UTF-16 (5.1 Tee-Object). */
// Quoted strings are data, not commands: a cmdlet list ('tee-object', ...) is no write (a corpus
// extractor's list of pipeline cmdlets, a test audit, 26 Nov 2026). The encoding value stays readable.
const unquoted = (l) => l.replace(/'(?!utf8)[^']*'|"(?!utf8)[^"]*"/gi, "''");
export const bomWrite = (l) => code(l) && (/\b(Set-Content|Add-Content|Out-File)\b[^|]*-Encoding\s+['"]?utf8(BOM)?\b/i.test(unquoted(l)) || /\bTee-Object\b(?![^|]*-Variable)/i.test(unquoted(l)));

// ---------- reading code ----------

const JS = /\.(m?[jt]sx?|cjs|vue|svelte)$/;
const lineOf = (text, index) => text.slice(0, index).split('\n').length;
const json = (text) => { try { return JSON.parse(text); } catch { return null; } };
/** A JSON file that may carry comments and trailing commas (tsconfig), as an object or null. */
export const jsonc = (text) => json(blankJs(text).replace(/,(\s*[}\]])/g, '$1'));
/** A finding about a whole file is waived by a `project-rules:` line in it that names the key. */
const waivedFor = (text, key) => text.split('\n').some((l) => WAIVED.test(l) && l.includes(key));
const deps = (pkg) => ({ ...pkg?.dependencies, ...pkg?.devDependencies });
const dirOf = (f) => f.replace(/[^/]*$/, '');

const SPECIAL = /[/'"`]/g;
const until = (text, mark, from, keep) => { const j = text.indexOf(mark, from); return j < 0 ? text.length : j + keep; };
function quoteEnd(text, i) {
  for (let j = i + 1; j < text.length; j++) {
    if (text[j] === '\\') j++;
    else if (text[j] === text[i] || (text[i] !== '`' && text[j] === '\n')) return j + 1;
  }
  return text.length;
}
/** Where the token at i ends, and its kind: a comment, a quoted string or plain code. */
function token(text, i) {
  const two = text.slice(i, i + 2);
  if (two === '//') return [until(text, '\n', i, 0), 'comment'];
  if (two === '/*') return [until(text, '*/', i + 2, 2), 'comment'];
  if ('\'"`'.includes(text[i])) return [quoteEnd(text, i), 'string'];
  SPECIAL.lastIndex = i + 1;
  const next = SPECIAL.exec(text);
  return [next ? next.index : text.length, 'code'];
}
/** JS text with comments (and, unless keepStrings, quoted strings) blanked; newlines stay, so
 *  every match keeps its line number. Regex literals count as code. */
export function blankJs(text, keepStrings = true) {
  let out = '';
  for (let i = 0; i < text.length;) {
    const [end, kind] = token(text, i);
    const piece = text.slice(i, end);
    out += kind === 'code' || (kind === 'string' && keepStrings) ? piece : piece.replace(/[^\n]/g, ' ');
    i = end;
  }
  return out;
}
/** [specifier, line, type-only] for each import, export-from, dynamic import and require in JS
 *  text. A type-only import (`import type`) loads no code at run time. */
export function importsOf(text) {
  const src = blankJs(text);
  return [...src.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"])([^'"\n]+)\1/g)].map((m) => {
    const head = src.slice(Math.max(0, m.index - 400), m.index).match(/\b(?:import|export)\s+(type\b)?[^;]*$/);
    return [m[2], lineOf(src, m.index), Boolean(head?.[1])];
  });
}
/** The text of the {...} block that opens at `open`. */
function balanced(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(open, i + 1);
  }
  return text.slice(open);
}

// ---------- docs and git ----------

/** Top-level bullets under a gotcha heading (its subheadings too), each with its wrapped lines,
 *  indented or not: [line, text]. A date on an unindented wrapped line was read as missing, and a
 *  gotcha under a subheading was not read at all (a test audit, 24 Nov 2026). A tool-managed block's
 *  opening marker (`<!-- X:START`, `<!-- commonshared:begin`) ends the section: a generated block
 *  right after the gotchas opened with a subheading, and its bullets were read as gotchas (26 Nov 2026). */
const MANAGED_OPEN = /^\s*<!--\s*[\w-]+:(START|BEGIN)\b/i;
function gotchaItems(text) {
  const items = [];
  let level = 0; // the gotcha heading's level, 0 outside one
  text.split('\n').forEach((l, i) => {
    const h = l.match(/^(#{1,6})\s/);
    if (MANAGED_OPEN.test(l)) { level = 0; items.push(null); }
    else if (h) { if (!level || h[1].length <= level) level = /gotcha/i.test(l) ? h[1].length : 0; items.push(null); }
    else if (!level || !l.trim()) items.push(null);
    else if (/^[-*]\s/.test(l)) items.push([i + 1, l]);
    else if (items.at(-1)) items.at(-1)[1] += ` ${l.trim()}`;
  });
  return items.filter(Boolean);
}
/** Gotcha lines that do not read "rule — reason (incident, YYYY-MM-DD)". Template lines that
 *  still hold <rule> or <reason> are left alone. */
export function undatedGotchas(text) {
  return gotchaItems(text).filter(([, t]) => !WAIVED.test(t) && !/<(rule|reason)>/.test(t))
    .filter(([, t]) => !(/\s(—|–|-|--)\s|:\s/.test(t) && /\b\d{4}-\d{2}-\d{2}\b/.test(t)))
    .map(([n, t]) => `${n} ${t.trim().slice(0, 100)}`);
}
/** Gotcha lines that grew a journal note instead of being reworded: a later case widens the
 *  rule and adds its date, never "broken again" or a dated add-on (operator, 7 Dec 2026). A
 *  phrase right after a quote names the rule and does not count. */
const JOURNAL_NOTE = /(^|[^"'])(broken again|broken a third time|refined \d|again that evening|again the same day|replaces a \d)/i;
export function journalGotchas(text) {
  return gotchaItems(text).filter(([, t]) => JOURNAL_NOTE.test(t))
    .map(([n, t]) => `${n} ${t.trim().slice(0, 100)}`);
}

/** .gitignore blocks (runs of lines between blank lines) that do not open with a # comment. */
export function uncommentedBlocks(text) {
  let opens = true;
  return text.split('\n').flatMap((l, i) => {
    const s = l.trim();
    const bad = opens && s && !s.startsWith('#') && !WAIVED.test(l);
    opens = !s;
    return bad ? [`${i + 1} ${s}`] : [];
  });
}

const REFS = [
  [/\.(html?|vue|svelte|[jt]sx)$/, /\b(?:src|href)\s*=\s*["']([^"'#?{}$]+)["']/g, false],
  [/\.(css|scss|less|html?|vue|svelte)$/, /url\(\s*["']?([^"')#?{}$]+)["']?\s*\)/g, false],
  [JS, /(?:\bfrom\s*|\bimport\s*\(?\s*|new URL\(\s*)["'](\.{1,2}\/[^"']+)["']/g, false],
  [/\.(tscn|tres|gd|cs|godot)$/, /res:\/\/([^"'\s)\]]+)/g, true],
];
/** Local paths a file refers to: [candidate paths relative to the root, line]. A leading / or
 *  res:// is the root (a / path may also be under public/); a URL with a scheme is not local. */
export function assetRefs(file, text) {
  return REFS.filter(([ext]) => ext.test(file)).flatMap(([, re, fromRoot]) => [...text.matchAll(re)].flatMap((m) => {
    const ref = m[1].trim();
    if (!ref || /^[a-z][\w+.-]*:|^\/\/|^#/i.test(ref)) return [];
    const top = ref.replace(/^\/+/, '');
    const paths = fromRoot ? [top] : ref.startsWith('/') ? [top, `public/${top}`] : [posix.normalize(posix.join(posix.dirname(file), ref))];
    return [[paths.filter((p) => p && !p.startsWith('..')), lineOf(text, m.index)]];
  }));
}

// ---------- code shape ----------

const SIZE_CHECK = /check[-_]code[-_]size/;
const REPEATS_CHECK = /check[-_]repeated[-_]values/;
const RUNS_SCRIPT = /\b(?:(?:npm|bun) run|pnpm(?: run)?|yarn(?: run)?)\s+([\w:.-]+)/g;
/** Whether package script `name` (or what it runs, with its pre and post scripts) matches re. */
export function scriptReaches(scripts, name, re, seen = new Set()) {
  if (seen.has(name) || typeof scripts[name] !== 'string') return false;
  seen.add(name);
  const runs = [...scripts[name].matchAll(RUNS_SCRIPT)].map((m) => m[1]);
  return re.test(scripts[name]) || [`pre${name}`, `post${name}`, ...runs].some((n) => scriptReaches(scripts, n, re, seen));
}
/** A check matching `re` that the lint script does not reach (hasCheck: such a check file is in the package). */
export function lintCheckUnchained(scripts = {}, hasCheck = false, re = SIZE_CHECK, what = 'the size check') {
  const named = hasCheck || Object.values(scripts).some((s) => re.test(s));
  return named && !scriptReaches(scripts, 'lint', re) ? [`the lint script does not run ${what}: chain it into "lint" so the release gate runs it`] : [];
}
/** A size check the lint script does not reach (hasCheck: a check-code-size file is in the package). */
export const sizeCheckUnchained = (scripts = {}, hasCheck = false) => lintCheckUnchained(scripts, hasCheck, SIZE_CHECK, 'the size check');
/** A repeated-values check the lint script does not reach (docs/08 §5). */
export const repeatsCheckUnchained = (scripts = {}, hasCheck = false) => lintCheckUnchained(scripts, hasCheck, REPEATS_CHECK, 'the repeated-values check');

const ROLE = /(Model|Wording|Geometry)\.(m?[jt]sx?|cjs)$/;
const NOT_PURE = /(^|\/)(models|schemas)\/|(^|\/)use[A-Z][^/]*$|\.d\.ts$/;
/** Role-named pure modules (*Model, *Wording, *Geometry) with no test file of the same name.
 *  Files in models/ or schemas/ and ones that declare a database schema are data models; a
 *  use* file is a hook, not a pure module. */
export function untestedRoleModules(files, readFile = read) {
  const stem = (f) => f.split('/').pop().split('.')[0];
  const tested = new Set(files.filter((f) => IS_TEST.test(f)).map(stem));
  return files.filter((f) => ROLE.test(f) && !IS_TEST.test(f) && !NOT_PURE.test(f) && !tested.has(stem(f)))
    .filter((f) => { const t = readFile(f); return /\bfunction\b|=>/.test(t) && !/\bSchema\b|\.model\(|\.define\(/.test(t) && !waivedFor(t, 'pure-module'); });
}

/** Imports of a store slice from outside the store: only the slices and the files beside their
 *  folder (the store module, its types and helpers) may import a slice. */
export function sliceImports(files, readFile = read) {
  const dirs = [...new Set(files.filter((f) => /(^|\/)slices\/[^/]+Slice\.(m?[jt]sx?)$/.test(f)).map(dirOf))];
  if (!dirs.length) return [];
  const intoSlice = (f, spec) => {
    const target = `${spec.startsWith('.') ? posix.join(dirOf(f), spec) : spec}/`;
    // Only the slices themselves (*Slice); the pure helpers beside them (*Ops) are for anyone.
    if (!/Slice(\.\w+)?\/$/.test(target)) return false;
    return dirs.some((d) => target.startsWith(d)) || (!spec.startsWith('.') && /(^|\/)slices\//.test(target));
  };
  const home = (f) => dirs.some((d) => f.startsWith(d) || dirOf(f) === d.replace(/slices\/$/, ''));
  return files.filter((f) => JS.test(f) && !IS_TEST.test(f) && !home(f)).flatMap((f) => importsOf(readFile(f))
    .filter(([spec, n]) => intoSlice(f, spec) && !WAIVED.test(readFile(f).split('\n')[n - 1]))
    .map(([spec, n]) => `${f}:${n} imports ${spec}: import the store module instead`));
}

const DATA_DIR = /(^|\/)(lib|data|domain|model|models|core|utils)\//;
// A folder of UI code (a module named ui.ts is not one), or a component file.
const UI_PATH = /(^|\/)(components|ui|views|pages|screens|widgets)\/|(^|\/)(components|views|pages|screens|widgets)$|\.(jsx|tsx|vue|svelte)$/;
/** Imports of UI code from data or domain code (lib/, data/, domain/, model/, core/, utils/
 *  outside any UI folder). Packages are left out; @/ and ~/ aliases count as the source root. */
export function uiImports(files, readFile = read) {
  const isData = (f) => JS.test(f) && !UI_PATH.test(f) && DATA_DIR.test(f) && !IS_TEST.test(f);
  const target = (f, spec) => (spec.startsWith('.') ? posix.join(dirOf(f), spec) : /^[@~#]\/|^src\//.test(spec) ? spec : '');
  return files.filter(isData).flatMap((f) => importsOf(readFile(f))
    .filter(([spec, n, typeOnly]) => !typeOnly && UI_PATH.test(target(f, spec)) && !WAIVED.test(readFile(f).split('\n')[n - 1]))
    .map(([spec, n]) => `${f}:${n} imports ${spec}: data and domain code never import UI; move the shared part down`));
}

const FOREIGN = ['.worktrees', 'captures'];
/** Foreign folders present next to a tsconfig that its include takes in and its exclude does not name. */
export function tsconfigTakesIn(config, present) {
  if (!config || !present.length) return [];
  const broad = config.include ? config.include.some((p) => /^(\.\/)?(\*\*|\.\/?$)/.test(p)) : !config.files && !config.references;
  const bare = (e) => e.replace(/^\.\//, '').replace(/^\*\*\//, '').replace(/\/(\*\*(\/\*)?)?$/, '');
  return broad ? present.filter((d) => !(config.exclude ?? []).some((e) => bare(e) === d)) : [];
}

// ---------- tests ----------

const HOOK = /\b(?:before|after)(?:Each|All)\s*\(\s*(?:async\s*)?(?:\([^()]*\)|[\w$]+)\s*=>(?!\s*\{)/g;
// An expression body that can hand back a function: a bare name (`() => cleanup`), a mock or spy
// (vi.fn, vi.spyOn, vi.mocked(fn).mockClear(), jest.fn), or a call that returns an unsubscribe
// (subscribe, listen, on, watch). `() => rmSync(dir)` and `() => vi.useFakeTimers()` return
// nothing Vitest would run (a test audit, 24 Nov 2026).
const RETURNS_FN = /^\s*[\w$.]+\s*$|\b(?:vi|jest)\.(?:fn|spyOn|mocked)\b|\.mock\w*\(|\bspyOn\(|\b(?:subscribe|listen|on|once|watch|observe|addListener|register)\w*\(/;
/** The text of an arrow's expression body from `from` up to the hook call's `)` or next argument. */
export function arrowBody(src, from) {
  let depth = 0;
  for (let i = from; i < src.length; i++) {
    if ('([{'.includes(src[i])) depth++;
    else if (')]}'.includes(src[i]) && depth-- === 0) return src.slice(from, i);
    else if (src[i] === ',' && depth === 0) return src.slice(from, i);
  }
  return src.slice(from);
}
/** Lines with a setup or teardown hook whose arrow body is an expression that can return a
 *  function: Vitest runs a returned function as teardown, so the body goes in braces. */
export function hookFaults(text) {
  const src = blankJs(text, false);
  const lines = text.split('\n');
  return [...src.matchAll(HOOK)].filter((m) => RETURNS_FN.test(arrowBody(src, m.index + m[0].length)))
    .map((m) => lineOf(src, m.index)).filter((n) => !WAIVED.test(lines[n - 1]));
}

const BUILDS = /\b(?:(?:npm|bun) run|pnpm(?: run)?|yarn(?: run)?)\s+build\b|\btsc\b(?![^&|;]*--noEmit)|\b(?:vite|next) build\b/;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Whether script `name` is built for: a build before `head`, in its pre script, or before a call to it. */
function builtBefore(scripts, name, head) {
  if (BUILDS.test(head) || BUILDS.test(scripts[`pre${name}`] ?? '')) return true;
  const call = new RegExp(`\\brun\\s+${esc(name)}(?![\\w:-])`);
  return Object.values(scripts).some((cmd) => { const at = cmd.search(call); return at > 0 && BUILDS.test(cmd.slice(0, at)); });
}
/** test scripts that run over compiled output (dist/, build/, out/, the tsconfig outDir) without building first. */
export function testsWithoutBuild(scripts = {}, outDirs = []) {
  const reads = new RegExp(`(^|[\\s"'=])(\\./)?(${['dist', 'build', 'out', ...outDirs].map(esc).join('|')})/`);
  return Object.entries(scripts).filter(([name, cmd]) => /^test(:|$)/.test(name) && typeof cmd === 'string' && reads.test(cmd))
    .filter(([name, cmd]) => !builtBefore(scripts, name, cmd.slice(0, cmd.search(reads))))
    .map(([name]) => `"${name}" reads compiled output without building first: start it with npm run build &&`);
}

/** What is wrong with a test file's name, or null: test_<area>.py, <Module>.Tests.ps1, and
 *  .spec only for browser specs. */
export function misnamedTest(file, text = '') {
  const name = file.split('/').pop();
  if (/_test\.py$/.test(name) && /^\s*def test_/m.test(text)) return 'name it test_<area>.py';
  const psTest = /\.test\.ps1$/i.test(name) || (/(^|\/)tests?\//.test(file) && /[._]tests?\.ps1$/i.test(name) && !/\.tests\.ps1$/i.test(name));
  if (psTest) return 'name it <Module>.Tests.ps1 (Pester runs only *.Tests.ps1)';
  if (/\.spec\.[cm]?[jt]sx?$/.test(name) && !/(^|\/)e2e\//.test(file) && !PW_IMPORT.test(text)) return 'name a unit test <area>.test.*; .spec is for browser specs';
  return null;
}
const PW_IMPORT = /\bfrom\s*['"]@playwright\/test['"]|\brequire\(\s*['"]@playwright\/test['"]\s*\)/;

/** What a Playwright config lacks: workers: 1 and trace: 'retain-on-failure'. */
export function playwrightGaps(text) {
  const src = blankJs(text);
  return [[/\bworkers\s*:\s*1\b/, 'workers', 'workers: 1'], [/\btrace\s*:\s*['"]retain-on-failure['"]/, 'trace', "trace: 'retain-on-failure'"]]
    .filter(([re, key]) => !re.test(src) && !waivedFor(text, key)).map(([, , want]) => want);
}

const SOCKET = /\bnew WebSocket\(|\bEventSource\(|socket\.io|\.channel\(|\bwss?:\/\//;
const IDLE = /['"]network_?idle['"]/;

const MIN = { statements: 80, branches: 75, functions: 60, lines: 80 };
/** Coverage numbers below the shared gates, or missing from a gate that is set. */
export function gateFaults(found, keys = Object.keys(MIN)) {
  return keys.flatMap((k) => (found[k] === undefined ? [`set ${k}: ${MIN[k]}`] : found[k] < MIN[k] ? [`${k} ${found[k]} is below ${MIN[k]}`] : []));
}
/** The four numbers of a JS coverage object (`thresholds: {...}`, jest's `global: {...}`),
 *  per-file entries left out; null when the object is absent or sets 100 for all. */
export function thresholdsIn(text, key) {
  const at = text.search(new RegExp(`\\b${key}['"]?\\s*:\\s*\\{`));
  if (at < 0) return null;
  let inner = balanced(text, text.indexOf('{', at)).slice(1, -1);
  if (/\b100['"]?\s*:\s*true/.test(inner)) return null;
  while (/\{[^{}]*\}/.test(inner)) inner = inner.replace(/\{[^{}]*\}/g, '');
  const found = Object.fromEntries([...inner.matchAll(/\b(statements|branches|functions|lines)['"]?\s*:\s*(\d+)/g)].map((m) => [m[1], Number(m[2])]));
  return Object.keys(found).length ? found : null;
}
/** Coverage faults in one file: a Vitest or Jest config, package.json, or a Python config. */
export function coverageFaults(file, text) {
  if (/\.(toml|cfg|ini)$|(^|\/)\.coveragerc$/.test(file)) {
    const n = text.match(/^\s*fail_under\s*=\s*(\d+)|--cov-fail-under[= ](\d+)/m);
    return n && Number(n[1] ?? n[2]) < MIN.lines ? [`fail_under ${n[1] ?? n[2]} is below ${MIN.lines}`] : [];
  }
  const src = blankJs(text);
  const jest = src.search(/coverageThreshold/);
  const found = !/package\.json$|jest/.test(file) ? thresholdsIn(src, 'thresholds') : jest < 0 ? null : thresholdsIn(src.slice(jest), 'global');
  const node = Object.fromEntries([...src.matchAll(/--test-coverage-(lines|branches|functions)[= ](\d+)/g)].map((m) => [m[1], Number(m[2])]));
  return [...(found ? gateFaults(found) : []), ...(Object.keys(node).length ? gateFaults(node, ['branches', 'functions', 'lines']) : [])];
}

// ---------- CI ----------

/** A YAML `run:` value and the block lines under it, and the index of its last line. */
function runBlock(lines, i, value, col) {
  if (!/^[|>][-+]?\s*(#.*)?$/.test(value)) return [[value], i];
  const out = [];
  let j = i + 1;
  for (; j < lines.length && (!lines[j].trim() || lines[j].search(/\S/) > col); j++) if (lines[j].trim()) out.push(lines[j].trim());
  return [out, j - 1];
}
/** Each job's run commands in order, one entry per command line. */
export function jobCommands(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => /^jobs:/.test(l));
  const indent = lines.slice(start + 1).find((l) => l.trim() && !l.trim().startsWith('#'))?.search(/\S/);
  const jobs = [];
  for (let i = start + 1; start >= 0 && i < lines.length; i++) {
    if (lines[i].search(/\S/) === indent && /^\s*[\w-]+:/.test(lines[i])) jobs.push([]);
    const m = lines[i].match(/^(\s*(?:-\s+)?)run:\s*(.*)$/);
    if (!m || !jobs.length) continue;
    const [cmds, last] = runBlock(lines, i, m[2].trim(), m[1].length);
    jobs.at(-1).push(...cmds);
    i = last;
  }
  return jobs;
}
const ORDER = ['typecheck', 'lint', 'test', 'build', 'e2e'];
/** The CI stage a command belongs to, or null. `npm run build` counts only in a bundled app. */
export function stageOf(cmd, bundled = false) {
  if (/\btest:e2e\b|\bplaywright test\b/.test(cmd)) return 'e2e';
  if (/\btypecheck\b|\btsc\b[^|&;]*--noEmit|\b(mypy|pyright|vue-tsc)\b/.test(cmd)) return 'typecheck';
  if (/\blint\b|\b(eslint|oxlint|ruff|flake8)\b|Invoke-ScriptAnalyzer/.test(cmd)) return 'lint';
  if (RUNS_TESTS.test(cmd) || /run-tests\.ps1/.test(cmd)) return 'test';
  if (/\b(vite|next) build\b/.test(cmd) || (bundled && /\b(npm|pnpm|yarn|bun) (run )?build\b/.test(cmd))) return 'build';
  return null;
}
/** Commands that run before a stage the shared order puts first:
 *  typecheck → lint → test → build → e2e (the private-material grep is not recognised). */
export function ciOrderFaults(text, bundled = false) {
  if (!RUNS_TESTS.test(text) || waivedFor(text, 'ci-order')) return [];
  return jobCommands(text).flatMap((cmds) => {
    let top = -1;
    return cmds.flatMap((cmd) => {
      const at = ORDER.indexOf(stageOf(cmd, bundled));
      if (at < 0) return [];
      const late = at < top ? [`"${cmd}" (${ORDER[at]}) runs after ${ORDER[top]}`] : [];
      top = Math.max(top, at);
      return late;
    });
  });
}

/** The lines of the workflow step that holds line i. */
function stepAround(lines, i) {
  let s = i;
  while (s > 0 && !/^\s*-\s/.test(lines[s])) s--;
  const dash = lines[s].indexOf('-');
  let e = s + 1;
  while (e < lines.length && (!lines[e].trim() || lines[e].search(/\S/) > dash)) e++;
  return lines.slice(s, e).join('\n');
}
/** upload-artifact steps: a browser report uploads only if: failure() with a short retention;
 *  any other upload fails when it finds no files. */
export function uploadFaults(text) {
  const lines = text.split('\n');
  return lines.flatMap((l, i) => {
    if (!/^\s*(-\s+)?uses:\s*["']?actions\/upload-artifact@/.test(l)) return [];
    const step = stepAround(lines, i);
    if (WAIVED.test(step)) return [];
    if (!/playwright-report|test-results|blob-report/.test(step)) return /if-no-files-found:\s*["']?error/.test(step) ? [] : [`${i + 1} a package upload sets if-no-files-found: error`];
    const days = Number(step.match(/retention-days:\s*(\d+)/)?.[1] ?? Infinity);
    return [...(/^\s*(-\s+)?if:.*\bfailure\(\)/m.test(step) ? [] : [`${i + 1} upload the browser report only if: failure()`]),
      ...(days <= 14 ? [] : [`${i + 1} give the browser report a short retention-days (14 or less)`])];
  });
}

// ---------- security ----------

/** A server set to listen on every interface: 0.0.0.0 or :: as its host, --host with no
 *  address, an HttpListener + or * prefix, a Python ('', port) address, a
 *  bundler config with host: true, or (in JS) .listen(port) with no host. */
export function allInterfaces(line, file = '') {
  const l = line.replace(/^\s*(#|\/\/).*$/, '');
  if (/\b(host|hostname|bind|address)['"]?\s*[:=]\s*['"](0\.0\.0\.0|::)['"]|--(host|bind)[= ](0\.0\.0\.0|::)(?![\w.:])|--host(?=\s*$|\s*["'](?!\s*[,)])|\s*[&|;]|\s+--)/.test(l)) return true;
  // Not IPAddress::Any: a port probe binds it on purpose to see whether the port is free.
  if (/['"]https?:\/\/[+*]:|\(\s*\(\s*['"]['"]\s*,/.test(l)) return true;
  if (/\.config\.[cm]?[jt]s$/.test(file) && /\bhost\s*:\s*true\b/.test(l)) return true;
  return JS.test(file) && /\.listen\(\s*[^\s,(){}'"][^,(){}]*(\)|,\s*(\(|async\b|function\b|[\w$]+\s*=>))/.test(l);
}

const ORIGIN_READ = /headers\s*(?:\.\s*origin\b|\[\s*['"]origin['"]\s*\]|\.get\(\s*['"]origin['"])|getHeader\(\s*['"]origin['"]|Headers\[\s*['"]Origin['"]\s*\]/i;
export const LOOK_ALIKES = ['localhost.evil.example', '127.0.0.1.evil.example', 'localhost@evil.example', 'https://localhost'];
/** The look-alike origins that the test text never names ("null" counts as a quoted string). */
export function missingLookAlikes(testText) {
  return [...LOOK_ALIKES.filter((o) => !testText.includes(o)), ...(/['"]null['"]/.test(testText) ? [] : ['"null"'])];
}

/** CSP script sources that allow inline script (without a nonce or hash) or eval. default-src
 *  counts only in a file that sets no script-src. */
export function weakCsp(text) {
  const own = /script-src/.test(text);
  return text.split('\n').flatMap((l, i) => {
    const m = l.match(/script-src(?:-elem|-attr)?\b([^;"`\n]*)/) ?? (own ? null : l.match(/default-src\b([^;"`\n]*)/));
    if (!m || WAIVED.test(l)) return [];
    const inline = /'unsafe-inline'/.test(m[1]) && !/'(nonce-|sha(256|384|512)-)/.test(m[1]);
    return inline || /'unsafe-eval'/.test(m[1]) ? [`${i + 1} ${m[0].trim().slice(0, 100)}`] : [];
  });
}

const ENV_EXAMPLE = /(^|\/)(\.env(\.[\w-]+)?\.example|[\w.-]+\.env\.example|[\w.-]+\.(toml|ini|cfg)\.example)$/;
/** Whether the key on line i sits under a comment: the line above, or the head of its run of
 *  keys (a comment over a group of keys documents the group). */
function headed(lines, i) {
  let j = i - 1;
  while (j >= 0 && /^\s*[A-Za-z_][\w.-]*\s*=/.test(lines[j])) j--;
  return j >= 0 && /^\s*#/.test(lines[j]);
}
/** Keys in an example config with no comment above them, over their group, or after the value. */
export function undocumentedKeys(text) {
  const lines = text.split('\n');
  return lines.flatMap((l, i) => {
    const m = l.match(/^\s*([A-Za-z_][\w.-]*)\s*=/);
    if (!m || WAIVED.test(l) || /\s#/.test(l.slice(m[0].length)) || headed(lines, i)) return [];
    return [`${i + 1} ${m[1]}: say what it does and its default in a comment above it`];
  });
}

const PUBLIC_ENV = '(?:VITE|NEXT_PUBLIC|REACT_APP|EXPO_PUBLIC|PUBLIC|NUXT_PUBLIC)_\\w*(?:SECRET|PRIVATE|PASSWORD)\\w*';
const EXPOSED = new RegExp(`\\b(?:import\\.meta\\.env|process\\.env)\\.${PUBLIC_ENV}|^\\s*${PUBLIC_ENV}\\s*=`);
const KEYISH = /^(?!.*(?:PUBLISHABLE|ANON|PUBLIC))\w*(?:KEY|SECRET|TOKEN|PASSWORD)\w*$/;
/** A secret named for the client bundle (a public prefix with SECRET, PRIVATE or PASSWORD),
 *  read in code or set in an example env file. */
export const exposedSecret = (l) => EXPOSED.test(l);
/** Env keys a bundler config inlines at build time through `define`. */
export function definedKeys(text) {
  const src = blankJs(text);
  const at = src.search(/\bdefine\s*:\s*\{/);
  if (at < 0) return [];
  const block = balanced(src, src.indexOf('{', at));
  return [...new Set([...block.matchAll(/\benv\.(\w+)|\benv\[\s*['"](\w+)['"]\s*\]/g)].map((m) => m[1] ?? m[2]))].filter((k) => KEYISH.test(k));
}

/** A Windows path with single backslashes in JSON: invalid (\U) or silently wrong (\n, \t).
 *  The drive starts a string or an argument, so prose like `note:\n` is not one. */
export const rawWinPath = (l) => /(?<=["\s=])[A-Za-z]:\\(?![\\"/])/.test(l);

// ---------- the design sidecar ----------

// A token file derived from DESIGN.md (a tool's `.<tool>/design.json`, a design-tokens.json) went
// stale unseen in several projects: only an audit hint saw it (a test audit, 27 Nov 2026). The
// pattern is the hint's own (check-hints.mjs `SIDECAR`), so the two agree on what a sidecar is.
const SIDECAR = /(^|\/)\.[\w-]+\/design\.json$|(^|\/)design-tokens?\.json$/;
/** Sidecars older than DESIGN.md. `when(f)` is a file's last change: Infinity while it has
 *  uncommitted changes, 0 when unknown. A DESIGN.md or a sidecar with no known time is left alone;
 *  equal times (one commit, or a shallow clone) pass. */
export function staleSidecars(files, when) {
  const design = files.find((f) => /(^|\/)DESIGN\.md$/.test(f));
  const changed = design ? when(design) : 0;
  if (!changed) return [];
  return files.filter((f) => SIDECAR.test(f) && when(f) && when(f) < changed);
}

// ---------- the tests ----------

const workflows = () => only(/^\.github\/workflows\/[^/]+\.ya?ml$/);
const bad = (list) => assert.deepEqual(list, []);

test('[pinned-actions] every action is pinned by commit SHA with its tag in a comment', () => {
  bad(workflows().flatMap((f) => unpinnedActions(read(f)).map((x) => `${f}:${x}`)));
});

test('[ci-triggers] the workflow that runs the tests runs on push and pull_request, skips markdown, cancels superseded runs', () => {
  bad(workflows().flatMap((f) => ciGaps(read(f)).map((g) => `${f}: needs ${g}`)));
});

test('[lockfile] a package with dependencies has its lockfile committed, and CI installs it with npm ci', () => {
  bad([...missingLocks(FILES).map((f) => `${f}: no lockfile committed next to it`), ...grep(workflows(), npmInstall).map((x) => `${x}  -> npm ci`)]);
});

test('[settings-local] .claude/settings.local.json is ignored and not tracked', { skip: !IS_GIT && 'not a git repository' }, () => {
  const tracked = git('ls-files', '--', '.claude/settings.local.json')?.trim();
  // The project's own ignore files only: a developer's global ignore made this pass on one machine
  // and fail in CI (a test audit, 24 Nov 2026).
  const ignored = git('-c', 'core.excludesFile=', 'check-ignore', '-q', '--no-index', '.claude/settings.local.json') !== null;
  bad([...(tracked ? ['.claude/settings.local.json is tracked: git rm --cached it'] : []), ...(ignored ? [] : ['.claude/settings.local.json is not ignored: add it to .gitignore'])]);
});

test('[ignored-tracked] no tracked file matches an ignore pattern (ignoring does not untrack)', { skip: !IS_GIT && 'not a git repository' }, () => {
  bad((git('ls-files', '-ci', '--exclude-standard') ?? '').split('\n').filter(Boolean).map((f) => `${f}: ignored but tracked; git rm --cached it, or narrow the pattern`));
});

test('[cdn-pins] CDN scripts and style sheets name an exact version and carry integrity', () => {
  bad(only(/\.(html?|[jt]sx|vue|svelte|astro)$/).flatMap((f) => cdnFaults(read(f)).map((x) => `${f}:${x}`)));
});

test('[bad-ports] no server, script or URL uses a port browsers block', () => {
  const files = only(/(^|\/)package\.json$|\.(m?[jt]sx?|cjs|py|ps1|psm1|json|ya?ml|toml|env\.example|html?|cmd|sh)$/).filter((f) => !/(^|\/)package-lock\.json$/.test(f));
  bad(grep(files, (l) => badPorts(l).length > 0));
});

test('[host-permissions] an MV3 extension asks for per-origin hosts, never every site', () => {
  bad(only(/(^|\/)manifest\.json$/).flatMap((f) => { try { return hostWide(JSON.parse(read(f))).map((x) => `${f}: ${x}`); } catch { return []; } }));
});

test('[zip-entries] no script zips with Compress-Archive or CreateFromDirectory (backslash entries)', () => {
  bad(grep(only(/\.(ps1|psm1|psd1|cmd|bat)$|(^|\/)package\.json$/i), backslashZip));
});

test('[ps-encoding] PowerShell writes text without a BOM and never with Tee-Object', () => {
  bad(grep(only(PS), bomWrite));
});

const packages = () => only(/(^|\/)package\.json$/);
const pkgOf = (f) => json(read(f)) ?? {};
const usesDep = (re) => packages().some((f) => Object.keys(deps(pkgOf(f))).some((d) => re.test(d)));
const isFile = (p) => { try { return statSync(join(CONFIG.root, p)).isFile(); } catch { return false; } };

test('[gotcha-dated] each gotcha line reads rule — reason (incident, YYYY-MM-DD)', () => {
  const agentNotes = ['AGENTS.md', 'CLAUDE.md'];
  const notes = FILES.filter((f) => agentNotes.includes(f.split('/').pop()) && !IS_TEST.test(f));
  bad([
    ...notes.flatMap((f) => undatedGotchas(read(f)).map((x) => `${f}:${x}  -> add the reason and the dated incident`)),
    ...notes.flatMap((f) => journalGotchas(read(f)).map((x) => `${f}:${x}  -> reword the line so its rule covers the case; no "broken again" note`)),
  ]);
});

test('[gitignore-blocks] each .gitignore block opens with a comment that names its kind', () => {
  bad(only(/(^|\/)\.gitignore$/).flatMap((f) => uncommentedBlocks(read(f)).map((x) => `${f}:${x}  -> add a # line above: regenerable, machine-local, secret, not ours or reference-only`)));
});

test('[assets-tracked] no file refers to a local asset that git ignores (a clean checkout lacks it)', { skip: !IS_GIT && 'not a git repository' }, () => {
  const known = new Set(FILES);
  const lost = (p) => p && !known.has(p) && !CONFIG.skip.test(p) && !/(^|\/)\.godot\//.test(p);
  bad(only(/\.(html?|vue|svelte|m?[jt]sx?|cjs|css|scss|less|tscn|tres|gd|cs|godot)$/).flatMap((f) => {
    const lines = read(f).split('\n');
    return assetRefs(f, read(f)).map(([paths, n]) => [paths.find(isFile), n]).filter(([p, n]) => lost(p) && !WAIVED.test(lines[n - 1]))
      .map(([p, n]) => `${f}:${n} ${p} is ignored by git: track it (git add -f, or narrow the pattern) or stop referring to it`);
  }));
});

// A check file in the package folder or its scripts/ or tools/ counts as present.
const unchainedIn = (re, unchained) => packages().flatMap((f) => {
  const has = FILES.some((x) => x.startsWith(dirOf(f)) && /^((scripts|tools)\/)?[^/]+$/.test(x.slice(dirOf(f).length)) && re.test(x));
  return unchained(pkgOf(f).scripts, has).map((x) => `${f}: ${x}`);
});

test('[size-in-lint] a size check in the project is chained into its lint script', () => {
  bad(unchainedIn(SIZE_CHECK, sizeCheckUnchained));
});

test('[repeats-in-lint] a repeated-values check in the project is chained into its lint script', () => {
  bad(unchainedIn(REPEATS_CHECK, repeatsCheckUnchained));
});

test('[pure-module-tests] each role-named pure module (*Model, *Wording, *Geometry) has its own test file', () => {
  bad(untestedRoleModules(FILES).map((f) => `${f}: add ${f.replace(/\.(\w+)$/, '.test.$1')} next to it`));
});

test('[store-slices] code outside the store imports the store module, never a slice', () => {
  bad(sliceImports(FILES));
});

test('[imports-down] data and domain code never import UI code', () => {
  bad(uiImports(FILES));
});

test('[foreign-excluded] typecheck and lint leave out foreign folders (.worktrees/, captures/) that are present', () => {
  const present = (dir) => FOREIGN.filter((d) => existsSync(join(CONFIG.root, dir, d)));
  const ts = only(/(^|\/)[jt]sconfig(\.[\w-]+)?\.json$/).flatMap((f) => tsconfigTakesIn(jsonc(read(f)), present(dirOf(f))).map((d) => `${f}: add "${d}" to exclude`));
  const cs = only(/\.csproj$/).filter((f) => present(dirOf(f)).includes('.worktrees') && !read(f).includes('.worktrees')).map((f) => `${f}: add <Compile Remove=".worktrees/**" />`);
  const lint = only(/(^|\/)eslint\.config\.[cm]?[jt]s$/).flatMap((f) => (/includeIgnoreFile|gitignore/.test(read(f)) ? [] : present(dirOf(f)).filter((d) => !read(f).includes(d)))
    .map((d) => `${f}: add "${d}/**" to ignores`));
  bad([...ts, ...cs, ...lint]);
});

test('[hook-braces] Vitest and Jest setup and teardown hooks keep their bodies in braces', { skip: !usesDep(/^(vitest|jest|@jest\/globals)$/) && 'no Vitest or Jest' }, () => {
  bad(FILES.filter((f) => JS.test(f)).flatMap((f) => hookFaults(read(f)).map((n) => `${f}:${n} write the hook body in braces: a returned function runs as teardown`)));
});

test('[test-builds] a test script over compiled output runs the build first', () => {
  bad(packages().flatMap((f) => {
    const out = jsonc(read(`${dirOf(f)}tsconfig.json`))?.compilerOptions?.outDir?.replace(/^\.\//, '').replace(/\/$/, '');
    return testsWithoutBuild(pkgOf(f).scripts, out && out !== '.' ? [out] : []).map((x) => `${f}: ${x}`);
  }));
});

test('[test-names] test files are named by area: <area>.test.*, test_<area>.py, <Module>.Tests.ps1', () => {
  bad(FILES.filter((f) => /\.(py|ps1|[cm]?[jt]sx?)$/.test(f)).flatMap((f) => {
    const text = /\.(py|ps1)$|\.spec\./.test(f) ? read(f) : '';
    const why = misnamedTest(f, text);
    return why && !waivedFor(text, 'test-names') ? [`${f}: ${why}`] : [];
  }));
});

test('[e2e-dir] browser specs live in e2e/', () => {
  bad(FILES.filter((f) => /\.(spec|test)\.[cm]?[jt]sx?$/.test(f) && !/(^|\/)e2e\//.test(f) && PW_IMPORT.test(read(f)) && !waivedFor(read(f), 'e2e-dir'))
    .map((f) => `${f}: a browser spec; move it under e2e/`));
});

test('[playwright-config] Playwright runs with workers: 1 and trace: retain-on-failure', () => {
  const configs = only(/(^|\/)playwright\.config\.[cm]?[jt]s$/);
  const none = packages().filter((f) => Object.hasOwn(deps(pkgOf(f)), '@playwright/test') && !configs.some((c) => dirOf(c).startsWith(dirOf(f))))
    .map((f) => `${f}: uses Playwright but has no playwright.config`);
  bad([...none, ...configs.flatMap((f) => playwrightGaps(read(f)).map((g) => `${f}: set ${g}`))]);
});

test('[networkidle] with a realtime socket in the app, tests wait for a selector, never for network idle', () => {
  const socket = only(JS).find((f) => SOCKET.test(blankJs(read(f))));
  const tests = FILES.filter((f) => (IS_TEST.test(f) || /(^|\/)e2e\//.test(f)) && /\.(py|[cm]?[jt]sx?)$/.test(f));
  bad(socket ? grep(tests, (l) => IDLE.test(l)).map((x) => `${x}  -> wait for a selector (${socket} opens a socket, so the network never idles)`) : []);
});

test('[coverage-gates] coverage gates, where set, are statements 80, branches 75, functions 60, lines 80', () => {
  const files = only(/(^|\/)((vitest|vite|jest)\.config\.[cm]?[jt]s|package\.json|pyproject\.toml|setup\.cfg|tox\.ini|pytest\.ini|\.coveragerc)$/);
  bad(files.flatMap((f) => (waivedFor(read(f), 'coverage') ? [] : coverageFaults(f, read(f)).map((x) => `${f}: ${x}`))));
});

test('[ci-order] CI runs typecheck → lint → test → build → e2e', () => {
  const bundled = /\b(vite|webpack|rollup|esbuild|parcel|next|astro)\b/.test(pkgOf('package.json').scripts?.build ?? '');
  bad(workflows().flatMap((f) => ciOrderFaults(read(f), bundled).map((x) => `${f}: ${x}`)));
});

test('[upload-artifact] the browser report uploads only on failure with a short retention; packages fail when missing', () => {
  bad(workflows().flatMap((f) => uploadFaults(read(f)).map((x) => `${f}:${x}`)));
});

// A deployed service (container, platform config) must listen on every interface; the rule is for local servers.
const DEPLOYED = /(^|\/)(Dockerfile|fly\.toml|Procfile|vercel\.json|netlify\.toml|render\.yaml|app\.yaml|wrangler\.toml)$/;
test('[bind-local] local servers bind 127.0.0.1 (a LAN feature carries a waiver that points at its doc)', { skip: FILES.some((f) => DEPLOYED.test(f)) && 'a deployed service' }, () => {
  const files = only(/\.(m?[jt]sx?|cjs|py|ps1|psm1|cs|cmd|sh)$|(^|\/)package\.json$/).filter((f) => !bundled(f));
  bad(files.flatMap((f) => grep([f], (l) => allInterfaces(l, f))).map((x) => `${x}  -> bind 127.0.0.1`));
});

test('[origin-lookalikes] an Origin guard is tested with the look-alike origins', () => {
  // A guard of a local server: the file reads the Origin and names a loopback host.
  const local = only(/\.(m?[jt]sx?|cjs|py|ps1|psm1|cs)$/).filter((f) => !bundled(f) && /localhost|127\.0\.0\.1/.test(read(f)));
  const guard = grep(local, (l) => ORIGIN_READ.test(l))[0];
  // This file names the look-alikes itself, so its copies do not count as the project's tests.
  const tests = FILES.filter((f) => IS_TEST.test(f)).map(read).filter((t) => !t.includes('function missingLookAlikes')).join('\n');
  bad(guard ? missingLookAlikes(tests).map((o) => `${guard.split(' ')[0]} reads the Origin, but no test sends ${o}`) : []);
});

test('[csp-strict] a CSP the repo sets allows no inline script (without nonce or hash) and no eval', () => {
  bad(only(/\.(html?|m?[jt]sx?|cjs|py|ps1|psm1|cs|json|toml|ya?ml|conf)$|(^|\/)_headers$/).flatMap((f) => weakCsp(read(f)).map((x) => `${f}:${x}`)));
});

test('[env-example] the example config documents every key, and a project that loads .env commits one', () => {
  const examples = only(ENV_EXAMPLE);
  const loadsEnv = existsSync(join(CONFIG.root, '.env')) || usesDep(/^dotenv$/) || grep(only(/\.py$/), (l) => /\bload_dotenv\(/.test(l)).length > 0;
  const secrets = IS_GIT && existsSync(join(CONFIG.root, '.secrets')) && git('-c', 'core.excludesFile=', 'check-ignore', '-q', '--no-index', '.secrets/x') === null;
  bad([...(loadsEnv && !examples.some((f) => /\.env/.test(f)) ? ['the project loads .env but commits no .env.example'] : []),
    ...(secrets ? ['.secrets/ is not ignored: add it to .gitignore'] : []), ...examples.flatMap((f) => undocumentedKeys(read(f)).map((x) => `${f}:${x}`))]);
});

test('[client-keys] no secret is named for the client bundle or inlined by a build-time define', () => {
  const named = grep(only(/\.(m?[jt]sx?|cjs|vue|svelte|astro)$|(^|\/)\.env(\.[\w-]+)?\.example$/), exposedSecret).map((x) => `${x}  -> read it in a server route`);
  const defined = only(/(^|\/)(vite|webpack|next|astro|nuxt|svelte)\.config\.[cm]?[jt]s$/).flatMap((f) => definedKeys(read(f)).filter((k) => !waivedFor(read(f), k))
    .map((k) => `${f}: define inlines ${k} into the bundle; read it in a server route`));
  bad([...named, ...defined]);
});

test('[json-paths] JSON config writes Windows paths with / or doubled backslashes, never a raw drive path', () => {
  bad(grep(only(/\.(json|jsonc|json5)$/).filter((f) => !/(^|\/)package-lock\.json$/.test(f)), rawWinPath).map((x) => `${x}  -> write C:/path`));
});

// The times come from git, so without a repository there is nothing to compare.
test('[design-sidecar] a token file derived from DESIGN.md is regenerated with it', { skip: !IS_GIT && 'not a git repository: the times come from git' }, () => {
  const when = (f) => ((git('status', '--porcelain', '--', f) ?? '').trim() ? Infinity : Number((git('log', '-1', '--format=%ct', '--', f) ?? '').trim()) || 0);
  bad(staleSidecars(FILES, when).map((f) => `${f}: older than DESIGN.md; regenerate it from DESIGN.md and commit both`));
});

test('the design sidecar rule catches its case and leaves the right form alone (the check itself works)', () => {
  const at = (times) => (f) => times[f] ?? 0;
  const files = ['DESIGN.md', '.tool/design.json', 'src/a.ts'];
  assert.deepEqual(staleSidecars(files, at({ 'DESIGN.md': 200, '.tool/design.json': 100 })), ['.tool/design.json']);
  assert.deepEqual(staleSidecars(files, at({ 'DESIGN.md': 200, '.tool/design.json': Infinity })), [], 'regenerated, not yet committed');
  assert.deepEqual(staleSidecars(files, at({ 'DESIGN.md': 200, '.tool/design.json': 200 })), [], 'one commit, or a shallow clone');
  assert.deepEqual(staleSidecars(['DESIGN.md', 'src/a.ts'], at({ 'DESIGN.md': 200 })), [], 'no sidecar');
  assert.deepEqual(staleSidecars(['DESIGN.md', 'tokens/design-tokens.json'], at({ 'DESIGN.md': Infinity, 'tokens/design-tokens.json': 100 })), ['tokens/design-tokens.json'], 'DESIGN.md edited, the sidecar not');
});

test('each project rule catches its case and leaves the right form alone (the check itself works)', () => {
  const sha = 'a'.repeat(40);
  assert.equal(unpinnedActions('    - uses: actions/checkout@v4').length, 1);
  assert.equal(unpinnedActions(`    - uses: actions/checkout@${sha}`).length, 1, 'a SHA without its tag');
  assert.deepEqual(unpinnedActions(`    - uses: actions/checkout@${sha} # v4.2.2\n      uses: ./local-action`), []);
  const ci = 'on:\n  push:\n    paths-ignore: ["**.md"]\n  pull_request:\nconcurrency:\n  group: ci\n  cancel-in-progress: true\njobs:\n  t:\n    steps:\n      - run: npm test\n';
  assert.deepEqual(ciGaps(ci), []);
  assert.equal(ciGaps('on: [push]\njobs:\n  t:\n    steps:\n      - run: npm test\n').length, 3);
  assert.deepEqual(ciGaps('on:\n  push:\n    tags: ["v*"]\njobs:\n  r:\n    steps:\n      - run: gh release create\n'), [], 'a release workflow runs no tests');
  assert.deepEqual(ciGaps("on:\n  push:\n    tags:\n      - 'v*'\n  workflow_dispatch:\n\njobs:\n  b:\n    steps:\n      - run: npm test\n"), [], 'a tag-only release workflow that reruns the tests as its gate');
  assert.equal(ciGaps('on:\n  push:\n    branches: [main]\n    tags: ["v*"]\njobs:\n  t:\n    steps:\n      - run: npm test\n').length, 3, 'branches as well as tags: the CI workflow');
  const negated = ci.replace('paths-ignore: ["**.md"]', "paths:\n      - '**'\n      - '!**/*.md'\n      - 'CHANGELOG.md'");
  assert.deepEqual(ciGaps(negated), [], 'a paths: list that negates markdown is a markdown skip');
  assert.equal(ciGaps(ci.replace('paths-ignore: ["**.md"]', "paths:\n      - 'src/**'")).length, 1, 'a paths: list without a .md negation skips nothing');
  const pkg = (deps) => () => JSON.stringify({ dependencies: deps });
  assert.deepEqual(missingLocks(['package.json'], pkg({ a: '1.0.0' })), ['package.json']);
  assert.deepEqual(missingLocks(['package.json', 'package-lock.json'], pkg({ a: '1.0.0' })), []);
  assert.deepEqual(missingLocks(['package.json'], pkg({})), [], 'no dependencies, nothing to lock');
  assert.deepEqual(missingLocks(['package.json'], () => JSON.stringify({ name: '{' + '{SLUG}}', dependencies: { a: '1.0.0' } })), [], 'a starter template');
  assert.equal(ciGaps(ci.replace(' paths-ignore: ["**.md"]', '').replace('    \n', '') + '# project-rules: markdown is what the tests check\n').length, 0, 'a waived gap');
  assert.ok(npmInstall('      - run: npm install') && npmInstall('run: npm i && npm test'));
  assert.ok(!npmInstall('run: npm ci') && !npmInstall('run: npm install -g npm@11.6.0') && !npmInstall('run: npm install left-pad'));
  assert.equal(cdnFaults('<script src="https://unpkg.com/react@latest/umd/react.js"></script>').length, 2);
  assert.equal(cdnFaults('<script src="https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.js" integrity="sha384-x"></script>').length, 1, 'a major range is not exact');
  assert.deepEqual(cdnFaults('<script src="https://cdnjs.cloudflare.com/ajax/libs/d3/7.9.0/d3.min.js" integrity="sha384-x" crossorigin="anonymous"></script>'), []);
  assert.deepEqual(cdnFaults('<link rel="preconnect" href="https://unpkg.com">'), []);
  assert.deepEqual(badPorts('"dev": "vite --port 4190"'), [4190]);
  assert.deepEqual(badPorts('server.listen(6000)'), [6000]);
  assert.deepEqual(badPorts('open http://localhost:5173 and smtp port 25 in prose'), []);
  assert.deepEqual(hostWide({ manifest_version: 3, host_permissions: ['<all_urls>'], optional_host_permissions: ['https://example.com/*'] }), ['host_permissions: <all_urls>']);
  assert.deepEqual(hostWide({ manifest_version: 3, optional_host_permissions: ['https://example.com/*'] }), []);
  assert.deepEqual(hostWide({ manifest_version: 3, optional_host_permissions: ['https://*/*'] }), [], 'an optional ceiling, asked per origin at run time');
  assert.equal(hostWide({ manifest_version: 3, optional_host_permissions: ['<all_urls>'] }).length, 1);
  assert.ok(backslashZip('Compress-Archive -Path src\\* -DestinationPath out.zip') && backslashZip('[IO.Compression.ZipFile]::CreateFromDirectory($a, $b)'));
  assert.ok(!backslashZip('# never Compress-Archive here') && !backslashZip('tar -a -c -f out.zip *'));
  assert.ok(bomWrite('Set-Content -Path $p -Value $s -Encoding utf8') && bomWrite('$x | Tee-Object -FilePath log.txt'));
  assert.ok(!bomWrite('[IO.File]::WriteAllText($p, $s, (New-Object Text.UTF8Encoding $false))') && !bomWrite('$x | Tee-Object -Variable seen'));
  assert.ok(!bomWrite("  'select-string', 'tee-object', 'convertfrom-json',") && !bomWrite("  'tee' = 'Tee-Object'"), 'a cmdlet name held as data in a string is no write');
  assert.ok(bomWrite('"$x" | Tee-Object -FilePath $log') && bomWrite("'a' | Out-File $p -Encoding utf8"), 'a quoted value piped into the write is still one');
  assert.deepEqual(grep(['a.ps1'], bomWrite, () => 'Set-Content $p $s -Encoding utf8 # project-rules: read only by PowerShell'), []);
  // A guard's own pattern is not a use; the same text in a guard outside a pattern, or in any other file, is.
  const guard = "if ($line -match 'Compress-Archive') { throw 'zip with tar' }";
  assert.deepEqual(grep(['tools/lint-release.ps1'], backslashZip, () => guard), []);
  assert.equal(grep(['tools/lint-release.ps1'], backslashZip, () => 'Compress-Archive -Path dist -DestinationPath out.zip').length, 1);
  assert.equal(grep(['tools/build.ps1'], backslashZip, () => guard).length, 1);
  assert.ok(detectorLine('hooks/check.mjs', "const BAD = /Set-Content.*-Encoding utf8/i;") && !detectorLine('hooks/check.mjs', "const p = 'src/a/b.js';"));
});

test('each docs, git and code-shape rule catches its case and leaves the right form alone (the check itself works)', () => {
  assert.equal(blankJs("a('x'); // b\n/* c */ d", false), 'a(   );     \n        d');
  assert.deepEqual(importsOf("import a from './a.js';\n// import b from './b.js'\nconst c = await import('./c.js');\nexport * from \"./d.js\";\nimport type { E } from './e';"), [['./a.js', 1, false], ['./c.js', 3, false], ['./d.js', 4, false], ['./e', 5, true]]);
  assert.deepEqual(jsonc('{ // a comment\n "a": "http://x", }'), { a: 'http://x' });
  assert.equal(undatedGotchas('## Gotchas\n- Never X — it broke Y.\n- Never Z — it broke W (release, 2026-11-02).\n').length, 1);
  assert.deepEqual(undatedGotchas('## Conventions & gotchas\n- <rule> — <reason>.\n- Use A — B (a crash,\n  2026-11-01).\n## Other\n- no date here\n'), [], 'a template line, a wrapped date, another section');
  assert.deepEqual(undatedGotchas('## Gotchas\n- Use A — B (a crash,\n2026-11-01).\n'), [], 'a date on an unindented wrapped line');
  assert.equal(undatedGotchas('## Gotchas\n### Build\n- Never X — it broke Y.\n## Other\n### Notes\n- no\n').length, 1, 'a subheading stays inside, a sibling section does not');
  assert.equal(undatedGotchas('## Gotchas\n- Never X — it broke Y.\n\n<!-- TOOL_DISTILL:START — generated -->\n### Output\n- Prefer the tool for noisy commands.\n<!-- TOOL_DISTILL:END -->\n').length, 1, 'a managed block after the gotchas is not gotchas');
  assert.equal(journalGotchas('## Gotchas\n- Never X — it broke Y (release, 2026-11-02). Broken\n  again 2026-11-09 with Z.\n- Use A — B (a crash, 2026-11-01).\n').length, 1, 'a journal note, split by the wrap');
  assert.deepEqual(journalGotchas('## Gotchas\n- Reword, never add "broken again" — a list hides the rule (review, 2026-12-07).\n- Never X or Z — it broke Y (releases, 2026-11-02 and 2026-11-09).\n'), [], 'a quoted name of the rule, a reworded line');
  assert.deepEqual(uncommentedBlocks('# Regenerable\nnode_modules/\n\ndist/\n'), ['4 dist/']);
  assert.deepEqual(uncommentedBlocks('# Secret\n.env\n\n# Machine-local\n/temp/\n'), []);
  assert.deepEqual(assetRefs('web/index.html', '<img src="img/a.png"><a href="https://x.example/b.png"><link href="/c.css">'), [[['web/img/a.png'], 1], [['c.css', 'public/c.css'], 1]]);
  assert.deepEqual(assetRefs('scenes/main.tscn', '[ext_resource path="res://shaders/glow.gdshader"]'), [[['shaders/glow.gdshader'], 1]]);
  assert.equal(sizeCheckUnchained({ lint: 'eslint .' }, true).length, 1);
  assert.deepEqual(sizeCheckUnchained({ lint: 'eslint . && npm run size', size: 'node scripts/check-code-size.mjs' }, true), []);
  assert.deepEqual(sizeCheckUnchained({ lint: 'eslint .' }, false), [], 'no size check to chain');
  assert.match(repeatsCheckUnchained({ lint: 'eslint .', repeats: 'node scripts/check-repeated-values.mjs' })[0], /does not run the repeated-values check/);
  assert.deepEqual(repeatsCheckUnchained({ lint: 'eslint . && node scripts/check-repeated-values.mjs' }, true), []);
  assert.deepEqual(repeatsCheckUnchained({ lint: 'eslint . && node scripts/check-code-size.mjs' }, false), [], 'no repeated-values check to chain');
  const mods = { 'src/chartModel.ts': 'export const f = () => 1;', 'src/userModel.ts': 'export function g() {}', 'src/chartModel.test.ts': '', 'src/models/dbModel.js': 'module.exports = () => 1;', 'src/typesModel.ts': 'export type A = string;' };
  assert.deepEqual(untestedRoleModules(Object.keys(mods), (f) => mods[f]), ['src/userModel.ts']);
  const store = { 'src/store/slices/uiSlice.ts': '', 'src/store/useStore.ts': "import { ui } from './slices/uiSlice';", 'src/components/A.tsx': "import { ui } from '../store/slices/uiSlice';\nimport { useStore } from '../store/useStore';" };
  assert.deepEqual(sliceImports(Object.keys(store), (f) => store[f]), ['src/components/A.tsx:1 imports ../store/slices/uiSlice: import the store module instead']);
  const layers = { 'src/lib/format.ts': "import { Button } from '../components/Button';\nimport { clamp } from './math';", 'src/components/App.tsx': "import { fmt } from '../lib/format';", 'src/data/load.ts': "import x from '@/ui/theme';\nimport y from 'some-kit/ui';" };
  assert.deepEqual(uiImports(Object.keys(layers), (f) => layers[f]).map((x) => x.split(' ')[0]), ['src/lib/format.ts:1', 'src/data/load.ts:1']);
  const helpers = { 'src/store/slices/uiSlice.ts': '', 'src/store/slices/uiOps.ts': '', 'src/components/C.tsx': "import { op } from '../store/slices/uiOps';" };
  assert.deepEqual(sliceImports(Object.keys(helpers), (f) => helpers[f]), [], 'a pure helper beside the slices is not a slice');
  const notUi = { 'src/data/a.ts': "import t from '../i18n/ui';\nimport type { P } from '../components/Panel';", 'src/lib/useChartModel.ts': 'export const useChartModel = () => 1;' };
  assert.deepEqual(uiImports(Object.keys(notUi), (f) => notUi[f]), [], 'a module named ui, a type-only import');
  assert.deepEqual(untestedRoleModules(Object.keys(notUi), (f) => notUi[f]), [], 'a hook is not a pure module');
  assert.deepEqual(tsconfigTakesIn({ compilerOptions: {} }, ['.worktrees']), ['.worktrees']);
  assert.deepEqual(tsconfigTakesIn({ include: ['**/*.ts'], exclude: ['.worktrees/**'] }, ['.worktrees']), []);
  assert.deepEqual(tsconfigTakesIn({ include: ['src'] }, ['.worktrees', 'captures']), [], 'include names only the sources');
});

test('each test, CI and security rule catches its case and leaves the right form alone (the check itself works)', () => {
  assert.deepEqual(hookFaults('beforeEach(() => vi.mocked(fn).mockClear());\nbeforeEach(async () => {\n  await x();\n});\nafterAll(cleanup);'), [1]);
  // Only a body that can return a function: a spy, a bare name, an unsubscribe.
  assert.deepEqual(hookFaults("afterAll(() => rmSync(dir, { recursive: true }));\nbeforeEach(() => vi.useFakeTimers());\nafterEach(() => vi.useRealTimers(), 1000);"), []);
  assert.deepEqual(hookFaults("beforeEach(() => vi.spyOn(console, 'error'));\nafterEach(() => cleanup);\nbeforeAll(() => store.subscribe(log));"), [1, 2, 3]);
  assert.equal(arrowBody(' a(b, c)), 5);', 0), ' a(b, c)');
  assert.equal(testsWithoutBuild({ test: 'node --test dist/test/' }).length, 1);
  assert.deepEqual(testsWithoutBuild({ test: 'npm run build && node --test dist/test/ tests/' }), []);
  assert.deepEqual(testsWithoutBuild({ pretest: 'tsc -p .', test: 'node --test dist/' }), []);
  assert.deepEqual(testsWithoutBuild({ test: 'npm run build && npm run test:unit', 'test:unit': 'node --test out/' }), [], 'built by the script that calls it');
  assert.equal(testsWithoutBuild({ test: 'tsc --noEmit && node --test lib/' }, ['lib']).length, 1, 'a typecheck builds nothing');
  const pw = `import { test } from '${'@play' + 'wright/test'}';`;
  assert.ok(misnamedTest('tests/core_test.py', 'def test_a():\n    pass') && misnamedTest('tests/Core.test.ps1') && misnamedTest('src/lib/format.spec.ts', 'import { it } from "vitest";'));
  assert.ok(!misnamedTest('tools/run-tests.ps1') && !misnamedTest('scripts/smoke_test.py', 'print(1)') && !misnamedTest('e2e/flow.spec.ts', pw));
  assert.equal(misnamedTest('app/e2e/cards.spec.ts', "import { test } from './fixtures';"), null, 'a browser spec in e2e/ through a fixture');
  assert.ok(PW_IMPORT.test(pw) && !PW_IMPORT.test('import { test } from "node:test";'));
  assert.deepEqual(playwrightGaps("export default { workers: 1, use: { trace: 'retain-on-failure' } };"), []);
  assert.deepEqual(playwrightGaps("export default { workers: 10, use: { trace: 'on' } };"), ['workers: 1', "trace: 'retain-on-failure'"]);
  assert.ok(IDLE.test("await page.waitForLoadState('network" + "idle');") && !IDLE.test("await page.locator('#ready').waitFor();"));
  assert.ok(SOCKET.test('const ws = new WebSocket(url);') && !SOCKET.test('await fetch(url);'));
  assert.deepEqual(coverageFaults('vitest.config.ts', "test: { coverage: { thresholds: { statements: 80, branches: 75, functions: 60, lines: 80, 'src/a.ts': { lines: 10 } } } }"), []);
  assert.deepEqual(coverageFaults('vite.config.ts', 'coverage: { thresholds: { statements: 70, branches: 75, functions: 60 } }'), ['statements 70 is below 80', 'set lines: 80']);
  assert.deepEqual(coverageFaults('package.json', JSON.stringify({ jest: { coverageThreshold: { global: { statements: 80, branches: 75, functions: 60, lines: 80 } } } })), []);
  assert.deepEqual(coverageFaults('pyproject.toml', '[tool.coverage.report]\nfail_under = 60\n'), ['fail_under 60 is below 80']);
  assert.deepEqual(coverageFaults('package.json', JSON.stringify({ scripts: { test: 'node --test' } })), [], 'no gate set');
  assert.deepEqual(coverageFaults('vitest.config.ts', "coverage: { thresholds: { 'src/a.ts': { statements: 96, lines: 97 } } }"), [], 'per-file ratchets only');
  const steps = (...cmds) => `on: [push]\njobs:\n  check:\n    steps:\n${cmds.map((c) => `      - run: ${c}`).join('\n')}\n`;
  assert.deepEqual(ciOrderFaults(steps('npm ci', 'npm run typecheck', 'npm run lint', 'npm test', 'npm run build', 'npm run test:e2e'), true), []);
  assert.deepEqual(ciOrderFaults(steps('npm test', 'npm run lint'), true), ['"npm run lint" (lint) runs after test']);
  assert.deepEqual(ciOrderFaults(steps('npm run build', 'npm test')), [], 'a build that is not a bundle may come first');
  assert.deepEqual(jobCommands('jobs:\n  a:\n    steps:\n      - run: |\n          ruff check .\n          pytest -q\n  b:\n    steps:\n      - run: mypy .\n'), [['ruff check .', 'pytest -q'], ['mypy .']]);
  const up = (body) => `jobs:\n  e2e:\n    steps:\n      - uses: actions/upload-artifact@${'a'.repeat(40)} # v4\n${body}`;
  assert.deepEqual(uploadFaults(up('        if: failure()\n        with:\n          path: playwright-report/\n          retention-days: 7\n')), []);
  assert.equal(uploadFaults(up('        with:\n          path: playwright-report/\n')).length, 2);
  assert.deepEqual(uploadFaults(up('        with:\n          path: release/*.zip\n          if-no-files-found: error\n')), []);
  assert.equal(uploadFaults(up('        with:\n          path: release/*.zip\n')).length, 1);
  assert.ok(allInterfaces("app.listen(PORT, () => log('up'));", 'server.js') && allInterfaces('uvicorn.run(app, host="0.0.0.0")', 'app.py'));
  assert.ok(allInterfaces('"dev": "vite --host"', 'package.json') && allInterfaces("$l.Prefixes.Add('http://+:8080/')", 'a.ps1') && allInterfaces('server: { host: true }', 'vite.config.ts'));
  assert.ok(!allInterfaces("server.listen(port, '127.0.0.1');", 'server.js') && !allInterfaces('"dev": "vite --host 127.0.0.1 --port 5190"', 'package.json'));
  assert.ok(!allInterfaces('p.add_argument("--host", default="127.0.0.1")', 'cli.py') && !misnamedTest('tests/tools/run-tests.ps1'));
  assert.ok(!allInterfaces('sock.listen(5)', 'srv.py') && !allInterfaces('app.listen({ port });', 'a.ts') && !allInterfaces("parts.split('::')", 'a.ts'));
  assert.ok(ORIGIN_READ.test('const origin = req.headers.origin;') && ORIGIN_READ.test('origin = self.headers.get("Origin")'));
  assert.deepEqual(missingLookAlikes(`${LOOK_ALIKES.join(' ')} 'null'`), []);
  assert.deepEqual(missingLookAlikes("'http://localhost.evil.example'"), [...LOOK_ALIKES.slice(1), '"null"']);
  assert.equal(weakCsp(`<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'">`).length, 1);
  assert.equal(weakCsp("res.setHeader('Content-Security-Policy', \"default-src 'self' 'unsafe-eval'\");").length, 1);
  assert.deepEqual(weakCsp(`content="script-src 'self' 'nonce-abc' 'unsafe-inline'; style-src 'self' 'unsafe-inline'"`), []);
  assert.deepEqual(weakCsp(`"script-src 'self' 'wasm-unsafe-eval'"`), []);
  assert.deepEqual(undocumentedKeys('# Server address (defaults 5190, 127.0.0.1)\nPORT=5190\nHOST=127.0.0.1\n\nDEBUG=0  # 1 prints requests\n# OPTIONAL_KEY=\n\nTOKEN=\n'), ['8 TOKEN: say what it does and its default in a comment above it']);
  assert.ok(exposedSecret('const k = import.meta.env.VITE_PAYMENT_SECRET;') && exposedSecret('VITE_SERVICE_PRIVATE_KEY='));
  assert.ok(!exposedSecret('const u = import.meta.env.VITE_API_URL;') && !exposedSecret('const k = process.env.PAYMENT_SECRET;'));
  assert.deepEqual(definedKeys("export default defineConfig({ define: { 'process.env.API_KEY': JSON.stringify(env.API_KEY), __V__: JSON.stringify(env.APP_VERSION) } });"), ['API_KEY']);
  assert.deepEqual(definedKeys("define: { 'import.meta.env.X': JSON.stringify(env.SERVICE_ANON_KEY) }"), []);
  assert.ok(rawWinPath('{ "cwd": "C:\\tools\\app" }'));
  assert.ok(!rawWinPath('{ "cwd": "C:\\\\tools\\\\app", "b": "D:/x", "u": "https:\\/\\/example.com", "t": "what it can\'t:\\nmore" }'));
  assert.ok(!allInterfaces('foreach ($a in [Net.IPAddress]::Loopback, [Net.IPAddress]::Any) {', 'Ports.psm1'), 'a port probe');
});
