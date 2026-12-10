// Stack rules that reading the repo can hold, as a dependency-free node:test: the PowerShell,
// Python, Node, Godot, investigation and browser-extension lines of rules/stack/*.md that a script
// can decide without running the project. Each test runs only when its stack is present and skips
// with the reason otherwise.
// Copy to tests/, run with `node --test tests/stack-rules.test.mjs` (STACK_RULES_ROOT=path checks
// another folder; `node sync/audit.mjs` in CommonShared does that). Read-only: it reads files and
// runs read-only git commands (ls-files, check-attr). A line that is right as it is carries
// `stack-rules: <why>`. A missing file or section is waived by a `stack-rules: [tag] <why>` line in
// that folder's AGENTS.md, an ignore gap by a `# stack-rules: <pattern> <why>` line in its
// .gitignore. Each reason is reviewed like a waiver.
// Ignore patterns come from the .gitignore files above and below a folder and, in a starter
// folder, from the "gitignore" field of its stack.json. A small reader matches them, not git, so a
// starter inside another repo is judged by its own patterns.
// Each test name starts with its [tag]; sync/rule-checks.json points each rule at its tag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const CONFIG = {
  root: process.env.STACK_RULES_ROOT || join(import.meta.dirname, '..'),
  // Data folders keep other people's code or samples as data; they are not the project's own.
  skip: /(^|\/)(node_modules|dist|build|vendor|\.venv|venv|coverage|release|\.git|corpus|samples?|fixtures|testdata|test-data|third[-_]party)\//i,
};

const WAIVED = /stack-rules:/;
const git = (...args) => {
  try { return execFileSync('git', ['-C', CONFIG.root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }); } catch { return null; }
};
const IS_GIT = git('rev-parse', '--is-inside-work-tree')?.trim() === 'true';

function walk(dir, rel = '') {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (CONFIG.skip.test(`${r}/`)) continue;
    // A folder with its own .git is another repository (a clone kept beside the code), not ours.
    if (e.isDirectory() && !existsSync(join(dir, e.name, '.git'))) out.push(...walk(join(dir, e.name), r));
    else if (e.isDirectory()) continue;
    else out.push(r);
  }
  return out;
}

const slash = (f) => f.replace(/\\/g, '/');
// AUDIT_FILES (set by an audit): a text file with one project-relative path a line, the tracked
// files minus vendored folders and minified files. When set, only those files are read.
const AUDIT = process.env.AUDIT_FILES ? readFileSync(process.env.AUDIT_FILES, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : null;
/** The project's files: the audit's list, else git-tracked (and new, unignored) ones, else every file present. */
const FILES = (AUDIT ?? (IS_GIT ? git('ls-files', '-co', '--exclude-standard').split('\n').filter(Boolean) : walk(CONFIG.root)))
  .map(slash).filter((f) => !f.endsWith('/') && !CONFIG.skip.test(f) && existsSync(join(CONFIG.root, f)));
/** Tracked files only, build and vendor folders included (a tracked exe or vendor file is the fault).
 *  Names only, never read: under AUDIT_FILES it still comes from git, as the list leaves vendor out. */
const TRACKED = IS_GIT ? (git('ls-files') ?? '').split('\n').filter(Boolean).map(slash) : FILES;
const read = (f) => { try { return readFileSync(join(CONFIG.root, f), 'utf8'); } catch { return ''; } };
// Tests hold the wrong forms on purpose (a self-test sample, a fixture), so the content checks
// leave them out.
// `.check.mjs`: the new-project scaffold's name for a copy-in test (see project-rules.test.mjs).
const IS_TEST = /(^|\/)(tests?|__tests__)\/|\.(test|spec|check)\.|(^|\/)test_[^/]+$|\.Tests\.ps1$/i;
// A detector spells what it detects: in a guard, lint or check file (by its name), a line that
// holds a regex literal or a pattern string (new RegExp, re.compile, -match '…', [regex]) is the
// guard, not a use (a test audit, 24 Nov 2026).
const GUARD_FILE = /(guard|lint|detect|scan|saniti[sz]|validat|policy|audit|hooks?|checks?|rules?)[^/\\]*$/i;
const PATTERN_LINE = /(^|[=(,:!&|?[\s])\/(?![/*\s])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[dgimsuyv]*(?=\s*[.,;)\]}:]|\s*$)|\bnew\s+RegExp\s*\(|\bre\.(?:compile|search|match|fullmatch|sub|findall)\s*\(|\[regex\]|\s-[ic]?(?:match|replace|split)\s+['"]/i;
export const detectorLine = (file, line) => GUARD_FILE.test(file) && PATTERN_LINE.test(line);
/** "file:line text" for each line of each file that matches, skipping waived lines and a guard's patterns. */
function grep(files, find, text = read) {
  return files.flatMap((f) => text(f).split('\n').flatMap((l, i) => (!WAIVED.test(l) && find(l) && !detectorLine(f, l) ? [`${f}:${i + 1} ${l.trim().slice(0, 120)}`] : [])));
}

/** The eol attribute git gives each file (null when unset). */
function gitEol(files) {
  if (!IS_GIT || !files.length) return {};
  const parts = (git('check-attr', '-z', 'eol', '--', ...files) ?? '').split('\0');
  const out = {};
  for (let i = 0; i + 2 < parts.length; i += 3) out[slash(parts[i])] = ['unspecified', 'unset'].includes(parts[i + 2]) ? null : parts[i + 2];
  return out;
}

// Every check reads through a view, so the self-test can hand it a made-up project.
const REAL = { files: FILES, tracked: TRACKED, read, attrs: gitEol };
/** A made-up project: { path: text }; tracked defaults to every file. */
function fake(map, tracked) {
  const files = Object.keys(map);
  return { files, tracked: tracked ?? files, read: (f) => map[f] ?? '', attrs: () => ({}) };
}

// ---------- paths ----------

const jp = (...parts) => parts.filter(Boolean).join('/');
const dirOf = (f) => (f.includes('/') ? f.slice(0, f.lastIndexOf('/')) : '');
const baseOf = (f) => f.slice(f.lastIndexOf('/') + 1);
const inDir = (dir, f) => !dir || f.startsWith(`${dir}/`);
/** f is dir or lies in it. */
const under = (dir, f) => dir === f || inDir(dir, f);
const relTo = (dir, f) => (dir ? f.slice(dir.length + 1) : f);
const uniq = (a) => [...new Set(a)];
const json = (t) => { try { return JSON.parse(String(t).replace(/^\uFEFF/, '')); } catch { return null; } };
/** JSON with comments and trailing commas, as tsconfig allows. */
const jsonc = (t) => json(t.replace(/\/\*[\s\S]*?\*\/|(^|[^:"\\])\/\/.*$/gm, '$1').replace(/,(\s*[}\]])/g, '$1'));
const pick = (v, re) => v.files.filter((f) => re.test(f) && !IS_TEST.test(f));
/** The folder a workflow belongs to (the one holding .github/). */
const repoOf = (f) => dirOf(dirOf(dirOf(f)));
const workflows = (v) => pick(v, /(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/);
/** 1-based line of the first line holding needle (a string or a regex), else 1. */
function lineOf(text, needle) {
  const i = text.split('\n').findIndex((l) => (typeof needle === 'string' ? l.includes(needle) : needle.test(l)));
  return i + 1 || 1;
}
/** Resolves . and .. segments. */
function normPath(p) {
  const out = [];
  for (const s of p.split('/')) {
    if (s === '..') out.pop();
    else if (s && s !== '.') out.push(s);
  }
  return out.join('/');
}
/** A folder-level finding is waived by a `stack-rules: [tag] <why>` line in that folder's AGENTS.md. */
const rootWaived = (v, dir, tag) => v.read(jp(dir, 'AGENTS.md')).split('\n').some((l) => WAIVED.test(l) && l.includes(`[${tag}]`));
const unwaived = (v, dir, tag, list) => (rootWaived(v, dir, tag) ? [] : list);

// ---------- ignore patterns ----------

/** One glob token as a regex piece: [piece, extra chars consumed]. */
function globPiece(s, i) {
  if (s.startsWith('**/', i)) return ['(?:.*/)?', 2];
  if (s.startsWith('**', i)) return ['.*', 1];
  const c = s[i];
  if (c === '*') return ['[^/]*', 0];
  if (c === '?') return ['[^/]', 0];
  const close = c === '[' ? s.indexOf(']', i + 1) : -1;
  if (close > i) return [s.slice(i, close + 1).replace(/^\[!/, '[^'), close - i];
  if (c === '\\' && i + 1 < s.length) return [s[i + 1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 1];
  return [c.replace(/[.+^${}()|[\]\\]/g, '\\$&'), 0];
}

/** A .gitignore line as { neg, dirOnly, re }, or null for a blank or comment line. */
export function parseIgnore(line) {
  let l = line.replace(/\r$/, '').replace(/(?<!\\)\s+$/, '');
  if (!l || l.startsWith('#')) return null;
  const neg = l.startsWith('!');
  if (neg) l = l.slice(1);
  const dirOnly = l.endsWith('/');
  if (dirOnly) l = l.slice(0, -1);
  const anchored = l.includes('/');
  let body = '';
  const s = l.replace(/^\//, '');
  for (let i = 0; i < s.length; i++) { const [piece, skip] = globPiece(s, i); body += piece; i += skip; }
  return { neg, dirOnly, re: new RegExp(`${anchored ? '^' : '(^|/)'}${body}$`) };
}

/** The ignore rules that apply in dir, outermost first, each with the folder it is relative to. */
function ignoreRules(v, dir) {
  const near = (b) => under(b, dir) || inDir(dir, b);
  const sources = v.files.filter((f) => baseOf(f) === '.gitignore' && near(dirOf(f)))
    .sort((a, b) => a.split('/').length - b.split('/').length);
  const rules = sources.flatMap((f) => v.read(f).split('\n').map(parseIgnore).filter(Boolean).map((r) => ({ ...r, base: dirOf(f) })));
  const stack = json(v.read(jp(dir, 'stack.json')))?.gitignore;
  if (typeof stack === 'string') rules.push(...stack.split('\n').map(parseIgnore).filter(Boolean).map((r) => ({ ...r, base: dir })));
  return rules;
}

/** Whether path (from the project root) is ignored: the last matching rule wins. */
export function isIgnored(rules, path) {
  let hit = false;
  for (const r of rules) {
    if (!inDir(r.base, path)) continue;
    const segs = relTo(r.base, path).split('/');
    if (segs.some((_, i) => (i < segs.length - 1 || !r.dirOnly) && r.re.test(segs.slice(0, i + 1).join('/')))) hit = !r.neg;
  }
  return hit;
}

/** Each want is [path in dir, should it be ignored, what to do, waiver key]. */
function ignoreGaps(v, dir, wants) {
  const rules = ignoreRules(v, dir);
  const own = jp(dir, '.gitignore');
  const where = v.files.includes(own) || !v.files.includes(jp(dir, 'stack.json')) ? own : `${jp(dir, 'stack.json')} "gitignore"`;
  // With no patterns at all, only a want that something be ignored is a gap.
  if (!rules.length) return wants.some(([, want]) => want) ? [`${where}: missing; add one (docs/11)`] : [];
  const waivers = v.files.filter((f) => baseOf(f) === '.gitignore' && under(dirOf(f), dir)).flatMap((f) => v.read(f).split('\n').filter((l) => WAIVED.test(l)));
  return wants.filter(([p, want, , key]) => isIgnored(rules, jp(dir, p)) !== want && !waivers.some((w) => w.includes(key)))
    .map(([, , advice]) => `${where}: ${advice}`);
}

// ---------- PowerShell ----------

/** Index just past the string that opens at i ('...' or "..."; doubled quotes and backticks escape). */
function strEnd(l, i) {
  const q = l[i];
  for (let j = i + 1; j < l.length; j++) {
    if (q === '"' && l[j] === '`') { j++; continue; }
    if (l[j] !== q) continue;
    if (l[j + 1] === q) { j++; continue; }
    return j;
  }
  return l.length;
}

function psBlock(l, i, acc) {
  const e = l.indexOf('#>', i + 2);
  if (e >= 0) return e + 2;
  acc.state = '<#';
  acc.cut = i;
  return -1;
}

function psString(l, i, acc) {
  const e = strEnd(l, i);
  if (l[i] === '"') acc.dq.push(l.slice(i + 1, e));
  acc.code += l[i] + l[i];
  return e + 1;
}

/** One token of a PowerShell line into acc; the next index, or -1 at the end of the code. */
function psStep(l, i, acc) {
  const c = l[i];
  if (l.startsWith('<#', i)) return psBlock(l, i, acc);
  if (c === '#') { acc.cut = i; return -1; }
  if (c === '@' && /^@["']\s*$/.test(l.slice(i))) { acc.state = `@${l[i + 1]}`; acc.code += '@'; return -1; }
  if (c === '"' || c === "'") return psString(l, i, acc);
  const n = c === '`' ? 2 : 1;
  acc.code += l.slice(i, i + n);
  return i + n;
}

/** A line inside a here-string: its body, or the closing '@ / "@ and the code after it. */
function hereLine(l, state) {
  const end = l.startsWith(`${state[1]}@`);
  return { code: end ? l.slice(2) : '', dq: state === '@"' && !end ? [l] : [], state: end ? null : state };
}

function psLine(line, state) {
  const l = line.replace(/\r$/, '');
  if (state === '@"' || state === "@'") return hereLine(l, state);
  const acc = { code: '', dq: [], state: null };
  let i = 0;
  if (state === '<#') {
    const e = l.indexOf('#>');
    if (e < 0) return { code: '', dq: [], state };
    i = e + 2;
  }
  while (i >= 0 && i < l.length) i = psStep(l, i, acc);
  return acc;
}

/** Each line of a PowerShell file as { code: strings and comments blanked, dq: double-quoted bodies }. */
export function psLines(text) {
  let state = null;
  return text.split('\n').map((line) => { const r = psLine(line, state); state = r.state; return r; });
}
/** The raw text of each line that holds code, '' for comment and here-string lines. */
const codeRaw = (text) => { const raw = text.split('\n'); return psLines(text).map((p, i) => (p.code.trim() ? raw[i] : '')); };
/** A parsed line with its raw text up to the comment. */
const withRaw = (p, raw) => ({ ...p, raw: raw.slice(0, p.cut ?? raw.length) });
/** Like grep, but find gets the parsed line ({ code, dq, raw }) and the next one. */
function psGrep(v, files, find, advice) {
  return files.flatMap((f) => {
    const raw = v.read(f).split('\n');
    const lines = psLines(v.read(f));
    return lines.flatMap((p, i) => (!WAIVED.test(raw[i]) && find(withRaw(p, raw[i]), lines[i + 1]) ? [`${f}:${i + 1} ${raw[i].trim().slice(0, 100)}  -> ${advice}`] : []));
  });
}

const PS7_ONLY = /^#requires\s.*(-Version\s+([6-9]|\d\d)|-PSEdition\s+Core)/im;
// Operators and parameters only 6+/7 parse; strings and comments are blanked before matching.
const PS7_SYNTAX = /&&|\|\||\?\?|\b(ForEach-Object|%)\s+-Parallel\b|\bConvertFrom-Json\b[^|;]*-AsHashtable\b|-Encoding\s+utf8NoBOM\b/i;
// Cmdlets that exist only in 6+/7, at a command position (not a variable, member or parameter name).
const PS7_CALL = /(?:^|[;|{(=]|&)\s*&?\s*(Test-Json|Join-String|ConvertFrom-Markdown|Get-Error)(?![\w-])/i;
/** Function names the project defines itself (a local Test-Json is not the 7 cmdlet). */
const psDefined = (v) => new Set(v.files.filter((f) => /\.(ps1|psm1)$/i.test(f))
  .flatMap((f) => [...v.read(f).matchAll(/^\s*function\s+(?:global:|script:)?([\w-]+)/gim)].map((m) => m[1].toLowerCase())));
const psFiles = (v, tests = true) => v.files.filter((f) => /\.(ps1|psm1)$/i.test(f) && (tests || !IS_TEST.test(f)) && !PS7_ONLY.test(v.read(f)));

/** What keeps a PowerShell file off the inbox 5.1: a BOM or other non-ASCII, 6+/7-only syntax and cmdlets. */
export function ps51Faults(text, defined = new Set()) {
  if (PS7_ONLY.test(text)) return [];
  const raw = text.split('\n');
  const out = text.startsWith('\uFEFF') ? ['1 a BOM: save the file as ASCII'] : [];
  psLines(text).forEach((p, i) => {
    if (WAIVED.test(raw[i])) return;
    if (/[^\x00-\x7f]/.test(raw[i].replace(/^\uFEFF/, ''))) out.push(`${i + 1} a non-ASCII character: write it as [char]0x..`);
    const call = p.code.match(PS7_CALL);
    const seven = p.code.match(PS7_SYNTAX) ?? (call && !defined.has(call[1].toLowerCase()) ? [call[1]] : null);
    if (seven) out.push(`${i + 1} ${seven[0].trim()} needs PowerShell 7: write the 5.1 form`);
  });
  return out;
}

/** 'lf', 'crlf', 'mixed' or 'none'. */
export function eolStyle(text) {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const lf = (text.match(/\n/g) ?? []).length - crlf;
  if (lf && crlf) return 'mixed';
  return crlf ? 'crlf' : lf ? 'lf' : 'none';
}

function cmdEolFaults(v) {
  const cmd = v.files.filter((f) => /\.(cmd|bat)$/i.test(f));
  const attrs = v.attrs(cmd);
  const out = cmd.filter((f) => ['lf', 'mixed'].includes(eolStyle(v.read(f)))).map((f) => `${f}:1 ${eolStyle(v.read(f))} endings: cmd.exe needs CRLF; set "*.cmd text eol=crlf" in .gitattributes and check it out again`);
  return [...out, ...cmd.filter((f) => attrs[f] && attrs[f] !== 'crlf').map((f) => `${f}: eol attribute is ${attrs[f]}: add "*.cmd text eol=crlf" and "*.bat text eol=crlf" to .gitattributes`)];
}

function psEolFaults(v) {
  const out = [];
  for (const ext of ['ps1', 'psm1', 'psd1']) {
    const files = v.files.filter((f) => f.toLowerCase().endsWith(`.${ext}`));
    const style = Object.fromEntries(files.map((f) => [f, eolStyle(v.read(f))]));
    const attrs = v.attrs(files);
    out.push(...files.filter((f) => style[f] === 'mixed').map((f) => `${f}: mixed line endings: normalise it to the repo's ending`));
    out.push(...files.filter((f) => attrs[f] && ['lf', 'crlf'].includes(style[f]) && style[f] !== attrs[f]).map((f) => `${f}: ${style[f]} endings but .gitattributes says eol=${attrs[f]}: check it out again`));
    const kinds = uniq(Object.values(style).filter((s) => s === 'lf' || s === 'crlf'));
    if (kinds.length > 1) out.push(`.${ext} files mix lf and crlf (${files.filter((f) => style[f] === 'crlf').slice(0, 3).join(', ')} are crlf): one ending per extension`);
  }
  return out;
}

/** .cmd/.bat not CRLF; a .ps1/.psm1/.psd1 off its attribute, mixed, or unlike the others of its extension. */
export const eolFaults = (v) => [...cmdEolFaults(v), ...psEolFaults(v)];

const SCOPES = /^(env|script|global|local|private|using|function|variable|alias|workflow)$/i;
/** "$name:" in a double-quoted string, which parses as a scope or drive qualifier. */
export const scopeColon = (p) => p.dq.some((s) => [...s.matchAll(/(?<!`)\$([A-Za-z_]\w*):(?!:)/g)].some((m) => !SCOPES.test(m[1])));

const ITERATE = /^ConvertFrom-Json\b[^|;)]*\|\s*(ForEach-Object|Where-Object|Measure-Object|Sort-Object|foreach|where|measure|sort|%|\?)(?=[\s{]|$)/i;
/** ConvertFrom-Json piped straight into an iterating cmdlet (5.1 hands a JSON array over as one object). */
export function jsonPipe(p, next) {
  const i = p.code.search(/\bConvertFrom-Json\b/i);
  if (i < 0) return false;
  let rest = p.code.slice(i);
  if (/\|\s*$/.test(rest) || /^\s*\|/.test(next?.code ?? '')) rest += ` ${next?.code ?? ''}`;
  return ITERATE.test(rest);
}

/** -like / -notlike with a literal pattern holding an unescaped [ (a wildcard class, not a bracket). */
export function likeBracket(p) {
  if (!/-[ic]?(not)?like\b/i.test(p.code)) return false;
  return [...p.raw.matchAll(/-[ic]?(?:not)?like\s+(['"])(.*?)\1/gi)].some((m) => (m[1] === "'" ? /(?<!`)\[/ : /(?<!``)\[/).test(m[2]));
}

export const fileHash = (p) => /\bGet-FileHash\b/i.test(p.code);
export const bareTar = (p) => /(?:^|[;|{(&])\s*tar(?:\.exe)?(?=\s|$)|\b(?:Start-Process|-FilePath)\s+tar(?:\.exe)?\b/i.test(p.code);
export const cmdStart = (p) => p.code.trim() !== '' && /\bcmd(?:\.exe)?\b[^#]*\/c\s+['"]?start\b/i.test(p.raw);

/** Folders that hold a PowerShell tool: a project root (the top, or a folder with its own README.md
 *  or AGENTS.md) with an entry .ps1 and lib/*.psm1. A helper subfolder with a lib/ is not a tool. */
function psToolRoots(v) {
  const roots = uniq(v.files.filter((f) => /(^|\/)lib\/[^/]+\.psm1$/i.test(f) && !IS_TEST.test(f)).map((f) => dirOf(dirOf(f))));
  const projectRoot = (d) => d === '' || v.files.some((f) => dirOf(f) === d && /^(README|AGENTS)\.md$/i.test(baseOf(f)));
  return roots.filter((d) => projectRoot(d) && v.files.some((f) => dirOf(f) === d && /\.ps1$/i.test(f)));
}

// A powershell line that starts a script (it names a .ps1); one that names none is a probe.
const PS_LINE = (l) => /\b(powershell|pwsh)(\.exe)?\b/i.test(l) && /\.ps1\b/i.test(l) && !/^\s*(rem\b|::)/i.test(l);
/** The first line of a .cmd that starts a PowerShell script, or -1. */
const scriptLine = (lines) => lines.findIndex(PS_LINE);

function launcherLineGaps(v, f) {
  const lines = v.read(f).split('\n');
  const i = scriptLine(lines);
  if (i < 0 || WAIVED.test(v.read(f))) return [];
  const l = lines[i];
  const at = `${f}:${i + 1}`;
  const need = ['-NoProfile', '-ExecutionPolicy\\s+Bypass', '-File'].filter((n) => !new RegExp(n, 'i').test(l)).map((n) => n.replace('\\s+', ' '));
  const out = need.length ? [`${at} add ${need.join(' ')}: powershell -NoProfile -ExecutionPolicy Bypass -File <slug>.ps1`] : [];
  const m = l.match(/-File\s+(?:"([^"]+)"|(\S+))/i);
  const target = normPath(jp(dirOf(f), slash((m?.[1] ?? m?.[2] ?? '').replace(/^%~dp0/i, ''))));
  if (m && !v.files.includes(target)) out.push(`${at} -File ${target} does not exist: point it at the entry script`);
  if (/\bpwsh\b/i.test(l) && !PS7_ONLY.test(v.read(target))) out.push(`${at} starts pwsh: start the inbox powershell (5.1)`);
  return out;
}

/** A PowerShell tool with no double-click launcher in its folder, and its launchers that start it
 *  wrongly. A .cmd that starts a .ps1 counts whatever its name; one that starts node and only
 *  probes something with powershell -Command is not a PowerShell launcher. */
export function launcherGaps(v) {
  return psToolRoots(v).flatMap((d) => {
    const ps = v.files.filter((f) => dirOf(f) === d && /\.cmd$/i.test(f) && scriptLine(v.read(f).split('\n')) >= 0);
    if (!ps.length) return unwaived(v, d, 'ps-launcher', [`${jp(d, 'Start <Name>.cmd')}: missing; add one running powershell -NoProfile -ExecutionPolicy Bypass -File <slug>.ps1`]);
    return ps.flatMap((f) => launcherLineGaps(v, f));
  });
}

const PESTER5 = /\bShould\s+-\w|\bBeforeDiscovery\b|\bNew-PesterConfiguration\b|\b(It|Describe|Context)\b[^{]*\s-ForEach\b/i;
/** Pester 4/5 syntax that the inbox Pester 3.4 does not read. */
export const pester5 = (p) => PESTER5.test(p.code);

/** The steps of a workflow as { line, text }. */
function stepsOf(text) {
  const lines = text.split('\n');
  const starts = lines.map((l, i) => (/^\s*-\s+(name|run|uses|shell|id|if|env|with):/.test(l) ? i : -1)).filter((i) => i >= 0);
  return starts.map((s, k) => ({ line: s + 1, text: lines.slice(s, starts[k + 1] ?? lines.length).join('\n') }));
}

/** A workflow running Pester without the 3.4.0 pin, or in a step that is not shell: powershell. */
export function pesterCiGaps(text, runnerPins = false) {
  if (!/Invoke-Pester|run-tests\.ps1/i.test(text) || WAIVED.test(text)) return [];
  // A pin in the workflow reaches only its own process; one inside the run-tests.ps1 it calls also holds.
  const pinned = /-RequiredVersion\s+['"]?3\.4\.0/i.test(text) || (runnerPins && /run-tests\.ps1/i.test(text));
  const out = pinned ? [] : ['1 pin Pester: Install-Module and Import-Module Pester -RequiredVersion 3.4.0'];
  const byDefault = /defaults:[\s\S]{0,60}shell:\s*powershell\b/.test(text);
  // A step that starts `powershell -File` runs 5.1 whatever its own shell is.
  const runsHere = (s) => /Invoke-Pester|run-tests\.ps1/i.test(s) && !/\bpowershell(\.exe)?\b[^\n]*-File\b/i.test(s);
  return [...out, ...stepsOf(text).filter((s) => runsHere(s.text) && !byDefault && !/^\s*shell:\s*powershell\s*$/m.test(s.text))
    .map((s) => `${s.line} run Pester with shell: powershell (5.1), not the runner's default pwsh`)];
}

/** Whether the folder's tools/run-tests.ps1 imports Pester -RequiredVersion 3.4.0 itself. */
const runnerPins = (v, d) => /-RequiredVersion\s+['"]?3\.4\.0/i.test(codeRaw(v.read(jp(d, 'tools/run-tests.ps1'))).join('\n'));
/** Folders whose tests/ holds Pester files. */
function psTestRoots(v) {
  return uniq(v.files.filter((f) => /\.Tests\.ps1$/i.test(f)).map((f) => {
    const parts = f.split('/');
    const i = parts.findIndex((s) => /^tests?$/i.test(s));
    return i < 0 ? dirOf(f) : parts.slice(0, i).join('/');
  }));
}

const ASCII_SCAN = /-gt\s*(127|0x7f)\b|-ge\s*(128|0x80)\b|\\x7f|\\x80|\\u007f|IsBasicLatin/i;
/** tools/run-tests.ps1 missing, not running Pester, or not failing on non-ASCII bytes. */
export function runTestGaps(v) {
  return psTestRoots(v).flatMap((d) => {
    const f = jp(d, 'tools/run-tests.ps1');
    if (!v.files.includes(f)) return unwaived(v, d, 'ps-run-tests', [`${f}: missing; add one that runs Pester and fails on non-ASCII bytes in any .ps1/.psm1`]);
    const code = codeRaw(v.read(f)).join('\n');
    const out = /\bInvoke-Pester\b/i.test(code) ? [] : [`${f}: does not run Invoke-Pester`];
    // The scan may sit in the runner or in a Pester file it runs (an encoding test).
    const tests = v.files.filter((t) => inDir(d, t) && /\.Tests\.ps1$/i.test(t)).map((t) => codeRaw(v.read(t)).join('\n'));
    return [code, ...tests].some((t) => ASCII_SCAN.test(t)) ? out : [...out, `${f}: no non-ASCII check: fail on any byte over 127 in a .ps1/.psm1`];
  });
}

const RELEASE_STEPS = [
  ['a clean-tree check (git status --porcelain)', (l) => /\bgit\s+status\s+--porcelain\b/i.test(l)],
  ['a version bump', (l) => /WriteAllText|Set-Content|Out-File|npm\s+version|\.Replace\(/i.test(l) && /version/i.test(l)],
  ['the tests', (l) => /run-tests|Invoke-Pester/i.test(l)],
  ['a tag (git tag)', (l) => /\bgit\s+tag\b/i.test(l)],
  ['a zip (git archive, tar, or ZipArchive entries written with /)', (l) => /\bgit\s+archive\b|\btar(\.exe)?\b|ZipArchive\b|CreateEntryFromFile\b|\bCreateEntry\(/i.test(l)],
  ['SHA256SUMS', (l) => /SHA256SUMS/.test(l)],
  ['a publish (gh release create)', (l) => /\bgh\s+release\s+create\b/i.test(l)],
];

/** A PowerShell tool without one release script, or a script that skips a step. */
export function releaseGaps(v) {
  return psToolRoots(v).flatMap((d) => {
    const scripts = v.files.filter((f) => inDir(d, f) && /^((tools|scripts)\/)?[^/]*release[^/]*\.ps1$/i.test(relTo(d, f)));
    if (!scripts.length) return unwaived(v, d, 'ps-release', [`${jp(d, 'tools/build-release.ps1')}: missing; release with one script: clean tree, bump, test, tag, zip, SHA256SUMS, publish`]);
    return scripts.flatMap((f) => {
      const lines = codeRaw(v.read(f));
      const gaps = RELEASE_STEPS.filter(([, has]) => !lines.some(has)).map(([what]) => `${f}: no ${what}`);
      return /param\s*\([\s\S]*\$Version\b/i.test(v.read(f)) ? gaps : [`${f}: take the version as -Version vX.Y.Z`, ...gaps];
    });
  });
}

/** gh release create with no git fetch --tags after it. */
export function fetchTagsGaps(text) {
  const lines = codeRaw(text);
  const at = lines.findIndex((l) => /\bgh\s+release\s+create\b/i.test(l) && !WAIVED.test(l));
  if (at < 0 || lines.slice(at + 1).some((l) => /\bgit\s+fetch\b.*--tags\b/i.test(l))) return [];
  return [`${at + 1} gh release create without git fetch --tags after it: add it, so the local copy has the tag`];
}

// ---------- Python ----------

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The body of one [section] of a TOML file, or null. */
export function tomlSection(text, name) {
  const m = text.match(new RegExp(`^\\[${esc(name)}\\][ \\t]*\\r?$([\\s\\S]*?)(?=^\\[|(?![\\s\\S]))`, 'm'));
  return m ? m[1] : null;
}
const pyRoots = (v) => v.files.filter((f) => baseOf(f) === 'pyproject.toml').map(dirOf);
const pySource = (v, d) => v.files.filter((f) => inDir(d, f) && f.endsWith('.py') && !IS_TEST.test(f));
const cliFiles = (v, d) => pySource(v, d).filter((f) => baseOf(f) === 'cli.py');
const IMPURE = /^\s*(import|from)\s+(typer|click|argparse|rich)\b|^[^#]*\b(print|input)\(/;

function coreGaps(v, cli) {
  const core = jp(dirOf(cli), 'core.py');
  if (!v.files.includes(core)) return [`${core}: missing; put the pure logic beside cli.py in core.py`];
  return grep([core], (l) => IMPURE.test(l), v.read).map((x) => `${x}  -> keep I/O in cli.py; core.py stays pure`);
}

/** A CLI without a [project.scripts] entry into cli.py, or a core.py that does I/O. */
export function cliShapeGaps(v) {
  return pyRoots(v).flatMap((d) => {
    const py = jp(d, 'pyproject.toml');
    const scripts = tomlSection(v.read(py), 'project.scripts');
    const clis = cliFiles(v, d);
    const out = [];
    if (clis.length && scripts === null) out.push(`${py}: no [project.scripts]; add <name> = "<pkg>.cli:app"`);
    if (scripts !== null && !/=\s*["'][\w.{}]*\bcli:\w+["']/.test(scripts)) out.push(`${py}:${lineOf(v.read(py), '[project.scripts]')} the entry point is not <pkg>.cli: move the commands into cli.py`);
    return [...out, ...clis.flatMap((c) => coreGaps(v, c))];
  });
}

function pyprojectVersionGaps(py, t) {
  const project = tomlSection(t, 'project') ?? '';
  const out = [];
  if (/^\s*version\s*=/m.test(project) || /^\s*version\s*=\s*["']/m.test(tomlSection(t, 'tool.poetry') ?? '')) out.push(`${py}:${lineOf(t, /^\s*version\s*=\s*["']/)} a static version: read it from __version__ with dynamic = ["version"]`);
  else if (!/dynamic\s*=\s*\[[^\]]*["']version["']/.test(project)) out.push(`${py}: add dynamic = ["version"] to [project]`);
  if (/^\[tool\.setuptools_scm\]|setuptools[-_]scm/m.test(t)) out.push(`${py}: the version comes from git tags: carry it in __version__ instead`);
  const attr = (tomlSection(t, 'tool.setuptools.dynamic') ?? '').match(/version\s*=\s*\{\s*attr\s*=\s*["']([^"']+)["']/);
  if (attr && !/\.__version__$/.test(attr[1])) out.push(`${py}: version attr ${attr[1]}: point it at <pkg>.__version__`);
  return out;
}

/** More or fewer than one __version__ carrier, or a pyproject that does not read it. */
export function versionGaps(v) {
  return pyRoots(v).flatMap((d) => {
    const py = jp(d, 'pyproject.toml');
    const carriers = pySource(v, d).filter((f) => baseOf(f) === '__init__.py' && /^__version__\s*=/m.test(v.read(f)));
    const out = pyprojectVersionGaps(py, v.read(py));
    if (!carriers.length) out.push(`${jp(d, 'src/<pkg>/__init__.py')}: no __version__ = "x.y.z": add it as the one version carrier`);
    if (carriers.length > 1) out.push(`${carriers.join(', ')}: more than one __version__: keep one`);
    return out;
  });
}

const DOCTOR_NEEDS = [['the version', /__version__|\bversion\(/], ['the Python version', /python_version|sys\.version/], ['the app home', /home/i]];
/** A CLI without a doctor command that prints the version, the Python version and the app home. */
export function doctorGaps(v) {
  return pyRoots(v).flatMap((d) => cliFiles(v, d)).flatMap((c) => {
    const t = v.read(c);
    const m = t.match(/^([ \t]*)(?:async\s+)?def\s+doctor\b[\s\S]*?(?=^\1\S|(?![\s\S]))/m);
    if (!m) return [`${c}: no doctor command: add one that prints the version, the Python version and the app home`];
    return DOCTOR_NEEDS.filter(([, re]) => !re.test(m[0])).map(([what]) => `${c}:${lineOf(t, /def\s+doctor\b/)} doctor does not print ${what}`);
  });
}

const HOME_VAR = /(?:environ(?:\.get)?\s*[([]|getenv\s*\()\s*f?["']([A-Z0-9_{}]+_HOME)["']/g;
/** An app home read from <APP>_HOME with no autouse conftest fixture moving it to tmp_path. */
export function testHomeGaps(v) {
  return pyRoots(v).flatMap((d) => {
    const vars = uniq(pySource(v, d).flatMap((f) => [...v.read(f).matchAll(HOME_VAR)].map((m) => m[1])));
    if (!vars.length) return [];
    const confs = v.files.filter((f) => inDir(d, f) && baseOf(f) === 'conftest.py');
    if (!confs.length) return [`${jp(d, 'tests/conftest.py')}: missing; add an autouse fixture that sets ${vars[0]} to tmp_path`];
    const text = confs.map((f) => v.read(f)).join('\n');
    const fixture = /autouse\s*=\s*True/.test(text) && /tmp_path/.test(text);
    return vars.filter((n) => !fixture || !text.includes(n)).map((n) => `${confs[0]}: no autouse fixture pointing ${n} at tmp_path: add one with monkeypatch.setenv`);
  });
}

const NET_IMPORT = /^\s*(import|from)\s+(requests|httpx|aiohttp|urllib3|urllib\.request|socket|websockets?)\b/m;
/** Tests that reach the network while pytest does not skip `network` by default. */
export function networkMarkGaps(v) {
  return pyRoots(v).flatMap((d) => {
    const tests = v.files.filter((f) => inDir(d, f) && /(^|\/)(test_[^/]*|[^/]*_test|conftest)\.py$/.test(f));
    const net = tests.find((f) => /mark\.network\b/.test(v.read(f)) || NET_IMPORT.test(v.read(f)));
    if (!net) return [];
    const py = jp(d, 'pyproject.toml');
    const cfg = `${tomlSection(v.read(py), 'tool.pytest.ini_options') ?? ''}\n${v.read(jp(d, 'pytest.ini'))}`;
    const out = /addopts[^\n]*not network|addopts\s*=\s*\[[^\]]*not network/.test(cfg) ? [] : [`${py}: set addopts = "-m 'not network'" in [tool.pytest.ini_options] (${net} reaches the network)`];
    return /markers\s*=\s*\[[^\]]*\bnetwork\b|markers\s*=[^\n]*\n(?:[ \t]+[^\n]*\n)*?[ \t]+network\b/.test(cfg) ? out : [...out, `${py}: declare the network marker in markers`];
  });
}

/** A Python container image without PYTHONUNBUFFERED=1 (or python -u). */
export function unbufferedGaps(v) {
  const elsewhere = v.files.some((f) => /(^|\/)((docker-)?compose[\w.-]*\.ya?ml|fly\.toml)$/i.test(f) && /PYTHONUNBUFFERED\s*[:=]\s*["']?1/.test(v.read(f)));
  if (elsewhere) return [];
  return v.files.filter((f) => /(^|\/)(Dockerfile|Containerfile)([.-][\w.-]+)?$|\.Dockerfile$/i.test(f))
    .filter((f) => /^\s*FROM\s+\S*python|^\s*(CMD|ENTRYPOINT|RUN)\b.*\b(python3?|pip)\b/im.test(v.read(f)))
    .filter((f) => !/PYTHONUNBUFFERED[\s=]+["']?1|\bpython3?\s+-u\b|"-u"/.test(v.read(f)) && !WAIVED.test(v.read(f)))
    .map((f) => `${f}:${lineOf(v.read(f), /^\s*FROM\b/i)} add ENV PYTHONUNBUFFERED=1, or the logs arrive late`);
}

const RUNS_PYINSTALLER = /^\s*(-\s*)?(run:\s*)?(&\s*)?(\S*python3?\S*\s+-m\s+)?pyinstaller\s|PyInstaller\.__main__\.run\(/im;
// Publishing a release: a local build script that only builds the exe ships nothing.
const PUBLISHES = /\bgh\s+release\s+(create|upload)\b|action-gh-release|upload-release-asset/i;
/** A built exe tracked in git, or a release that ships an exe without SHA256SUMS. */
export function exeGaps(v) {
  const names = [...v.files.filter((f) => f.endsWith('.spec')).map((f) => baseOf(f).slice(0, -5)),
    ...pyRoots(v).flatMap((d) => [...(tomlSection(v.read(jp(d, 'pyproject.toml')), 'project.scripts') ?? '').matchAll(/^\s*["']?([\w.{}-]+)["']?\s*=/gm)].map((m) => m[1]))].map((n) => n.toLowerCase());
  const exes = v.tracked.filter((f) => /\.exe$/i.test(f) && (/(^|\/)(dist|build|release)\//i.test(f) || names.includes(baseOf(f).slice(0, -4).toLowerCase())));
  const builders = pick(v, /(^|\/)\.github\/workflows\/[^/]+\.ya?ml$|\.(ps1|sh|cmd|bat|py|mjs)$/i).filter((f) => RUNS_PYINSTALLER.test(v.read(f)) && PUBLISHES.test(v.read(f)));
  return [...exes.map((f) => `${f}: a built exe in git: git rm --cached it and ship it as a release asset`),
    ...builders.filter((f) => !/SHA256SUMS/.test(v.read(f)) && !WAIVED.test(v.read(f))).map((f) => `${f}:${lineOf(v.read(f), PUBLISHES)} releases the exe without SHA256SUMS: write one beside it and upload both`)];
}

const onBlock = (t) => t.match(/^on:[\s\S]*?(?=^\S)/m)?.[0] ?? t.match(/^on:.*$/m)?.[0] ?? '';
const isTagRelease = (t) => /^\s+tags:|^\s+release:|^on:.*\b(release|tags)\b/m.test(onBlock(t));
/** A tag-triggered Python release that never compares the tag with __version__. */
export function tagVersionGaps(v) {
  const roots = pyRoots(v);
  const checks = (f) => {
    const t = v.read(f);
    const scripts = [...t.matchAll(/[\w./-]+\.(py|ps1|sh|mjs)\b/g)].map((m) => normPath(jp(repoOf(f), m[0])));
    return /__version__/.test(t) || WAIVED.test(t) || scripts.some((s) => /__version__/.test(v.read(s)));
  };
  return workflows(v).filter((f) => roots.includes(repoOf(f)) && isTagRelease(v.read(f)) && /\b(python|pip|pyinstaller)\b/i.test(v.read(f)) && !checks(f))
    .map((f) => `${f}: a tag release that does not compare the tag with __version__: fail the job when they differ`);
}

const usesPytest = (v, d) => v.files.some((f) => inDir(d, f) && /(^|\/)(test_[^/]*|conftest)\.py$/.test(f)) || /\[tool\.pytest/.test(v.read(jp(d, 'pyproject.toml')));
function pyIgnoreWants(v, d) {
  const wants = ['.venv', 'venv', 'build', 'dist'].map((x) => [`src/pkg/Lib/${x}/x.py`, false, `${x}/ is not anchored: write /${x}/ so a deeper ${x}/ (a bundled Lib/venv/) stays tracked`, x]);
  const project = v.files.includes(jp(d, 'pyproject.toml'));
  if (project || usesPytest(v, d)) wants.push(['src/pkg/__pycache__/m.cpython-312.pyc', true, 'ignore __pycache__/', '__pycache__']);
  if (usesPytest(v, d)) wants.push(['.pytest_cache/v/cache/x', true, 'ignore .pytest_cache/', '.pytest_cache']);
  if (project) wants.push(['.venv/pyvenv.cfg', true, 'ignore /.venv/', '.venv'], ['src/pkg.egg-info/PKG-INFO', true, 'ignore *.egg-info/', 'egg-info']);
  return wants;
}
/** Python output that is not ignored, or ignored with an unanchored pattern. */
export const pyIgnoreGaps = (v) => uniq(['', ...pyRoots(v)]).flatMap((d) => ignoreGaps(v, d, pyIgnoreWants(v, d)));

// ---------- Node ----------

const nodeRoots = (v) => v.files.filter((f) => baseOf(f) === 'package.json').map(dirOf);
const pkgOf = (v, d) => json(v.read(jp(d, 'package.json'))) ?? {};
const hasTsconfig = (v, d) => v.files.includes(jp(d, 'tsconfig.json'));
const depsOf = (p) => ({ ...p.dependencies, ...p.devDependencies, ...p.peerDependencies, ...p.optionalDependencies });

/** Top-level TypeScript packages; a package inside another one is driven by its parent's scripts. */
const scriptRoots = (v) => nodeRoots(v).filter((d) => hasTsconfig(v, d) && !nodeRoots(v).some((r) => r !== d && inDir(r, d)));
const tsNoEmit = (v, d) => jsonc(v.read(jp(d, 'tsconfig.json')))?.compilerOptions?.noEmit === true;
/** What a TypeScript package's scripts lack: build, typecheck (tsc --noEmit), test, smoke, lint kept apart
 *  (that a test over compiled output builds first is project-rules [test-builds]). */
export function scriptGaps(pkg, noEmit = false) {
  const s = { ...pkg.scripts };
  // A typecheck script may be spelled type-check or check:types.
  if (!s.typecheck) s.typecheck = s['type-check'] ?? s['check:types'];
  const out = ['build', 'typecheck', 'test', 'smoke'].filter((k) => !s[k]).map((k) => `add a "${k}" script`);
  if (s.typecheck && !/\b(vue-)?tsc\b[^&|;]*--noEmit/.test(s.typecheck) && !noEmit) out.push('"typecheck" runs tsc --noEmit');
  out.push(...['build', 'typecheck', 'test'].filter((k) => /\b(eslint|biome)\b|npm run lint/.test(s[k] ?? '')).map((k) => `"${k}" runs the linter: keep lint a separate script`));
  return out;
}
/** The project has one smoke entry for all of it: a "smoke" script in the root package.json, or scripts/smoke.*. */
export const projectSmoke = (v) => Boolean(pkgOf(v, '').scripts?.smoke) || v.files.some((f) => /^scripts\/smoke\.[\w]+$/.test(f));
/** scriptGaps of package folder d; a sub-package (ui-src/) needs no smoke of its own when the project has one. */
export function packageGaps(v, d) {
  const gaps = scriptGaps(pkgOf(v, d), tsNoEmit(v, d));
  return d && projectSmoke(v) ? gaps.filter((g) => g !== 'add a "smoke" script') : gaps;
}

/** Workspace folders of a root package.json (globs with * and **). */
function workspaceDirs(v, d, pkg) {
  const globs = Array.isArray(pkg.workspaces) ? pkg.workspaces : pkg.workspaces?.packages ?? [];
  return globs.flatMap((g) => {
    const re = new RegExp(`^${esc(jp(d, g.replace(/^\.\//, '').replace(/\/$/, ''))).replace(/\\\*\\\*/g, '.*').replace(/\\\*/g, '[^/]+')}$`);
    return nodeRoots(v).filter((r) => re.test(r));
  });
}

/** A dependency on a workspace package that is not "*". */
export function workspaceGaps(v) {
  return nodeRoots(v).flatMap((d) => {
    const dirs = workspaceDirs(v, d, pkgOf(v, d));
    const names = new Set(dirs.map((w) => pkgOf(v, w).name).filter(Boolean));
    return [d, ...dirs].flatMap((p) => Object.entries(depsOf(pkgOf(v, p))).filter(([n, ver]) => names.has(n) && ver !== '*' && !String(ver).startsWith('workspace:'))
      .map(([n, ver]) => `${jp(p, 'package.json')}:${lineOf(v.read(jp(p, 'package.json')), `"${n}"`)} "${n}": "${ver}" -> "*" (a pin drifts and npm asks the registry)`));
  });
}

function tsconfigExtends(f, c) {
  const e = typeof c?.extends === 'string' && c.extends.startsWith('.') ? c.extends : null;
  return e ? normPath(jp(dirOf(f), e.endsWith('.json') ? e : `${e}.json`)) : null;
}
function hasInclude(v, f, depth = 0) {
  const c = jsonc(v.read(f));
  if (!c || c.include || c.files) return true;
  const base = tsconfigExtends(f, c);
  return Boolean(base && depth < 5 && v.files.includes(base) && hasInclude(v, base, depth + 1));
}
/** A tsconfig (not one only extended by others) with no include or files, here or in what it extends. */
export function includeGaps(v) {
  const configs = v.files.filter((f) => /(^|\/)tsconfig[^/]*\.json$/.test(f));
  const bases = new Set(configs.map((f) => tsconfigExtends(f, jsonc(v.read(f)))).filter(Boolean));
  return configs.filter((f) => !bases.has(f) && !hasInclude(v, f)).map((f) => `${f}:1 no "include": add "include": ["src"] so a scratch .ts stays out of the typecheck`);
}

/** Vite writes dist/ unless its config names another outDir. */
const viteToDist = (v, d) => !v.files.filter((f) => dirOf(f) === d && /^vite\.config\.[cm]?[jt]s$/.test(baseOf(f)))
  .some((f) => /\boutDir\s*:/.test(v.read(f)) && !/\boutDir\s*:\s*['"`](\.\/)?dist\/?['"`]/.test(v.read(f)));
function buildsDist(v, d) {
  const outDir = jsonc(v.read(jp(d, 'tsconfig.json')))?.compilerOptions?.outDir ?? '';
  const build = pkgOf(v, d).scripts?.build ?? '';
  return normPath(outDir) === 'dist' || (/\bvite build\b/.test(build) && viteToDist(v, d)) || /\btsup\b|--out-?dir[= ]\.?\/?dist\b/.test(build);
}
/** tsc writes *.tsbuildinfo only for an incremental or build-mode run. */
const writesBuildInfo = (v, d) => /\btsc\b[^&|;]*(\s-b\b|--build\b|--incremental\b)/.test(Object.values(pkgOf(v, d).scripts ?? {}).join('\n'))
  || v.files.some((f) => dirOf(f) === d && /^tsconfig[^/]*\.json$/.test(baseOf(f)) && /"(incremental|composite)"\s*:\s*true/.test(v.read(f)));
function nodeIgnoreWants(v, d) {
  const scripts = Object.values(pkgOf(v, d).scripts ?? {}).join(' ');
  const wants = [['src/dist/x.ts', false, 'dist/ is not anchored: write /dist/ so a deeper dist/ stays tracked', 'dist']];
  if (buildsDist(v, d)) wants.push(['dist/index.js', true, `ignore the build output ${jp(d, 'dist/')} (anchored /dist/; nested outputs listed as packages/*/dist/)`, 'dist']);
  if (writesBuildInfo(v, d)) wants.push(['tsconfig.tsbuildinfo', true, 'ignore *.tsbuildinfo', 'tsbuildinfo']);
  if (/\b(c8|nyc)\b|--coverage|--experimental-test-coverage/.test(scripts)) wants.push(['coverage/lcov.info', true, 'ignore coverage/', 'coverage']);
  return wants;
}
/** Node build output that is not ignored, or ignored with an unanchored dist/. */
export const nodeIgnoreGaps = (v) => nodeRoots(v).flatMap((d) => ignoreGaps(v, d, nodeIgnoreWants(v, d)));

const jsCode = (l) => !/^\s*(\/\/|\*|\/\*)/.test(l);
export const stdoutLog = (l) => jsCode(l) && /\bconsole\.(log|info|debug)\s*\(|\bprocess\.stdout\.write\s*\(/.test(l);
export const unprefixed = (l) => jsCode(l) && /\bconsole\.(error|warn)\s*\(\s*(['"`])(?!\[|\$\{)/.test(l);
/** The source of each stdio MCP server package (not its scripts/ or tools/, not a nested package). */
function mcpFiles(v) {
  const roots = nodeRoots(v);
  return roots.filter((d) => '@modelcontextprotocol/sdk' in depsOf(pkgOf(v, d))).flatMap((d) => {
    const own = (f) => !roots.some((r) => r !== d && inDir(d, r) && inDir(r, f));
    const src = pick(v, /\.[cm]?[jt]sx?$/).filter((f) => inDir(d, f) && own(f) && !/^(scripts|tools)\//.test(relTo(d, f)));
    return src.some((f) => /StdioServerTransport/.test(v.read(f))) ? src : [];
  });
}
/** A stdio MCP server writing to stdout, or logging to stderr without a [name] prefix. */
export const mcpStdoutGaps = (v) => [...grep(mcpFiles(v), stdoutLog, v.read).map((x) => `${x}  -> stdout is the protocol: log with console.error("[name] ...")`),
  ...grep(mcpFiles(v), unprefixed, v.read).map((x) => `${x}  -> start each log with a [name] prefix`)];

const NPX_TSX = /\bnpx\s+(?:-y\s+|--yes\s+)?tsx\b/;
function npxTsxConfigs(v) {
  const hits = [];
  const walkJson = (f, o) => {
    if (!o || typeof o !== 'object') return;
    if (o.command === 'npx' && Array.isArray(o.args) && o.args.includes('tsx')) hits.push(`${f}:${lineOf(v.read(f), '"tsx"')} "command": "npx" with tsx  -> "command": "node", "args": ["--import", "tsx", "<entry>.ts"]`);
    Object.values(o).forEach((x) => walkJson(f, x));
  };
  v.files.filter((f) => f.endsWith('.json') && !/(^|\/)(package(-lock)?|tsconfig[^/]*)\.json$/.test(f) && /"npx"/.test(v.read(f))).forEach((f) => walkJson(f, jsonc(v.read(f))));
  return hits;
}
/** A server started through npx tsx (a launcher that leaves its child on the port). */
export function tsxGaps(v) {
  const scripts = pick(v, /(^|\/)package\.json$/).flatMap((f) => Object.entries(json(v.read(f))?.scripts ?? {})
    .filter(([k, cmd]) => (/^(start|dev|serve|server|mcp|watch)(:|$)/.test(k) || /server/i.test(cmd)) && NPX_TSX.test(cmd))
    .map(([k]) => `${f}:${lineOf(v.read(f), `"${k}"`)} "${k}" -> node --import tsx <entry>.ts, not npx tsx`));
  const launchers = grep(pick(v, /\.(cmd|bat|ps1|psm1|sh)$/i), (l) => NPX_TSX.test(l) && !/^\s*(#|rem\b|::)/i.test(l), v.read).map((x) => `${x}  -> node --import tsx <entry>.ts`);
  return [...scripts, ...launchers, ...npxTsxConfigs(v)];
}

/** A Vite + TypeScript build that does not typecheck first. */
export function viteBuildGap(pkg) {
  const b = pkg.scripts?.build ?? '';
  if (!('vite' in depsOf(pkg)) || !/\bvite build\b/.test(b)) return null;
  return /(\b(vue-)?tsc\b|run typecheck)[\s\S]*&&[\s\S]*\bvite build\b/.test(b) ? null : `"build": "${b}" -> "tsc -b && vite build"`;
}

/** External @import lines after @import "tailwindcss" (PostCSS drops them). */
export function tailwindOrder(text) {
  const lines = text.split('\n');
  const tw = lines.findIndex((l) => /^\s*@import\s+["']tailwindcss["']/.test(l));
  if (tw < 0) return [];
  return lines.flatMap((l, i) => (i > tw && !WAIVED.test(l) && /^\s*@import\s+(url\(\s*)?["']?(https?:)?\/\//.test(l)
    ? [`${i + 1} an external @import after @import "tailwindcss": move it above, or PostCSS drops it`] : []));
}

// ---------- Godot ----------

const godotRoots = (v) => v.files.filter((f) => baseOf(f) === 'project.godot').map(dirOf);
const rel = (v, d, re) => v.files.filter((f) => inDir(d, f) && re.test(relTo(d, f)));

/** A csproj that does not exclude .worktrees/ from the build. */
export const csprojGaps = (v) => godotRoots(v).flatMap((d) => rel(v, d, /\.csproj$/))
  .filter((f) => !/<Compile\s+Remove\s*=\s*["'][^"']*\.worktrees/i.test(v.read(f)) && !WAIVED.test(v.read(f)))
  .map((f) => `${f}:1 add <Compile Remove=".worktrees/**" /> to an ItemGroup, or the build compiles every worktree`);

/** No DevRunner (--smoke --seed, --shots) in scripts/dev/, or no TestRunner scene. */
export function devToolGaps(v) {
  return godotRoots(v).flatMap((d) => {
    // A C# DevRunner may be split over partial-class files (DevRunner.*.cs): read them together.
    const parts = rel(v, d, /^scripts\/dev\/[^/]*DevRunner[^/]*\.(cs|gd)$/i);
    const runner = parts.find((f) => /^DevRunner\.(cs|gd)$/i.test(baseOf(f))) ?? parts[0];
    const text = parts.map((f) => v.read(f)).join('\n');
    const out = runner ? ['--smoke', '--seed', '--shots'].filter((x) => !text.includes(x)).map((x) => `${runner}: no ${x} mode`)
      : [`${jp(d, 'scripts/dev/DevRunner.cs')}: missing; add a DevRunner with --smoke --seed N and --shots <dir>`];
    // A C# or GDScript TestRunner in scripts/dev/ may be run as the scene's root at run time.
    if (!rel(v, d, /(^|\/)[^/]*TestRunner[^/]*\.tscn$|^scripts\/dev\/[^/]*TestRunner[^/]*\.(cs|gd)$/i).length) out.push(`${jp(d, 'scripts/dev/TestRunner.tscn')}: missing; add a TestRunner scene that exits 1 on a failure`);
    return unwaived(v, d, 'godot-dev-tools', out);
  });
}

// Only reads count: a load call with one whole literal path, or a scene's ext_resource. A path the
// code writes, a folder it lists, one it builds from parts, and one named in a comment do not.
const RES_LOAD = /\b(?:GD\.Load|ResourceLoader\.(?:Load|LoadThreadedRequest)|load|preload)\s*(?:<[^>()]*>)?\s*\(\s*@?"res:\/\/([^"]+)"\s*[,)]/g;
const RES_EXT = /\[ext_resource\b[^\]]*\bpath="res:\/\/([^"]+)"/g;
/** The res:// files a line reads (scene: true for .tscn/.tres), leaving out folders and built paths. */
export function resRefs(line, scene = false) {
  if (!scene && /^\s*(\/\/|#|\*|\/\*)/.test(line)) return [];
  return [...line.matchAll(scene ? RES_EXT : RES_LOAD)].map((m) => m[1])
    .filter((p) => /\.[A-Za-z0-9]+$/.test(p) && !/[{}*%]/.test(p) && !p.startsWith('.godot/'));
}
/** res:// references that do not resolve to a tracked file. */
export function resGaps(v) {
  return godotRoots(v).flatMap((d) => rel(v, d, /\.(tscn|tres|cs|gd)$/).filter((f) => !IS_TEST.test(f)).flatMap((f) => {
    const scene = /\.(tscn|tres)$/.test(f);
    const lines = v.read(f).split('\n');
    return lines.flatMap((l, i) => (WAIVED.test(l) ? [] : resRefs(l, scene).filter((p) => !v.tracked.includes(normPath(jp(d, p))))
      .map((p) => `${f}:${i + 1} res://${p} is not a tracked file: add it, or fix the path`)));
  }));
}

/** A project.godot without config/version. */
export const godotVersionGaps = (v) => godotRoots(v).map((d) => jp(d, 'project.godot'))
  .filter((f) => !/^config\/version\s*=\s*"[^"]+"/m.test(tomlSection(v.read(f), 'application') ?? ''))
  .map((f) => `${f}: no config/version="x.y.z" under [application]: the version lives here`);

const GODOT_IGNORE = [['.godot/x', '.godot/'], ['.mono/x', '.mono/'], ['bin/x.dll', 'bin/'], ['obj/x', 'obj/'], ['export/game.zip', '/export/'], ['game.pck', '*.pck']];
/** Godot build output that is not ignored. */
export const godotIgnoreGaps = (v) => godotRoots(v).flatMap((d) => ignoreGaps(v, d, [
  ...GODOT_IGNORE.map(([p, pat]) => [p, true, `ignore ${pat}`, pat.replace(/^\/|\/$/g, '')]),
  ['scenes/export/x.tscn', false, 'export/ is not anchored: write /export/', 'export']]));

/** No line-ending check in tools/. */
export const eolToolGaps = (v) => godotRoots(v).filter((d) => !rel(v, d, /^tools\//).some((f) => /\\r\\n|\bcrlf\b|\beol\b|line[- ]ending/i.test(v.read(f))))
  .flatMap((d) => unwaived(v, d, 'godot-eol-tool', [`${jp(d, 'tools/')}: no line-ending check: put one in tools/ (scripts/ holds game code)`]));

// ---------- investigation ----------

/** Folders holding captures/ or findings/. */
function invRoots(v) {
  return uniq(v.files.flatMap((f) => {
    const parts = f.split('/');
    const i = parts.findIndex((s, k) => (s === 'captures' || s === 'findings') && k < parts.length - 1);
    return i < 0 ? [] : [parts.slice(0, i).join('/')];
  }));
}
const capRoots = (v) => invRoots(v).filter((d) => v.files.some((f) => inDir(jp(d, 'captures'), f)));
const ENTRY = [['path', (x) => typeof x === 'string' && x !== ''], ['source', (x) => typeof x === 'string' && x !== ''],
  ['captured', (x) => /^\d{4}-\d{2}-\d{2}/.test(x ?? '')], ['sha256', (x) => /^[0-9a-f]{64}$/i.test(x ?? '')]];
const entriesOf = (m) => (Array.isArray(m) ? m : m?.files ?? m?.captures ?? m?.entries ?? []);
const capPath = (p) => String(p ?? '').replace(/^(\.\/)?(captures\/)?/, '');

/** A capture without a MANIFEST.json entry, or an entry without path, source, captured date and sha256. */
export function manifestGaps(v) {
  return capRoots(v).flatMap((d) => {
    const mf = jp(d, 'captures/MANIFEST.json');
    if (!v.files.includes(mf)) return [`${mf}: missing; record each capture with path, source, captured, sha256`];
    const text = v.read(mf);
    const m = json(text);
    if (!m) return [`${mf}:1 not valid JSON`];
    const entries = entriesOf(m);
    const out = entries.flatMap((e) => ENTRY.filter(([k, ok]) => !ok(e?.[k])).map(([k]) => `${mf}:${lineOf(text, String(e?.path ?? '{'))} entry ${e?.path ?? '?'}: no valid "${k}"`));
    const listed = new Set(entries.map((e) => capPath(e?.path)));
    const caps = rel(v, d, /^captures\//).filter((f) => !/(^|\/)(MANIFEST\.json|README\.md|\.gitkeep|\.gitignore)$/.test(f));
    return [...out, ...caps.filter((f) => !listed.has(relTo(jp(d, 'captures'), f))).map((f) => `${f}: no MANIFEST.json entry: add path, source, captured, sha256`)];
  });
}

/** A MANIFEST.json that is ignored or not tracked. */
export const manifestTrackGaps = (v) => capRoots(v).flatMap((d) => {
  const mf = jp(d, 'captures/MANIFEST.json');
  if (isIgnored(ignoreRules(v, d), mf)) return [`${mf}: ignored, yet it is the provenance record: un-ignore it and track it`];
  return v.files.includes(mf) && !v.tracked.includes(mf) ? [`${mf}: not tracked: git add it`] : [];
});

/** captures/vendor/ not ignored, tracked vendor files, or no CI grep that fails on them. */
export function vendorGaps(v) {
  return capRoots(v).flatMap((d) => {
    const out = ignoreGaps(v, d, [['captures/vendor/x.bin', true, 'ignore /captures/vendor/ (vendor and proprietary material)', 'vendor']]);
    out.push(...v.tracked.filter((f) => inDir(jp(d, 'captures/vendor'), f)).map((f) => `${f}: vendor material in git: git rm --cached it`));
    const guards = [...workflows(v).filter((f) => under(repoOf(f), d)), ...v.files.filter((f) => inDir(d, f) && IS_TEST.test(f))];
    if (!guards.some((f) => /captures\/vendor/.test(v.read(f)) && /ls-files/.test(v.read(f)))) out.push(...unwaived(v, d, 'vendor-captures', [`${jp(d, '.github/workflows/')}: no CI step fails when captures/vendor/ is tracked: add one (test -z "$(git ls-files captures/vendor)")`]));
    return out;
  });
}

/** The items of a markdown list as { line, text, numbered }, continuation lines joined. */
function listItems(body, offset) {
  const items = [];
  body.forEach((l, i) => {
    const m = l.match(/^\s*(\d+[.)]|[-*+])\s+/);
    if (m) items.push({ line: offset + i + 1, text: l, numbered: /\d/.test(m[1]) });
    else if (items.length && l.trim()) items[items.length - 1].text += ` ${l.trim()}`;
  });
  return items;
}
const SETTLE = /settl|resolv|how to (check|test|verify|confirm|answer|find out)/i;
/** A HANDOVER.md without a Limits section, or without a numbered open-questions list saying how to settle each. */
export function handoverGaps(text, file) {
  const lines = text.split('\n');
  const out = lines.some((l) => /^#{1,6}\s+.*\blimits?\b/i.test(l)) ? [] : [`${file}: no Limits section: add one`];
  const q = lines.findIndex((l) => /^#{1,6}\s+.*\bopen questions?\b/i.test(l));
  if (q < 0) return [...out, `${file}: no Open questions section: add a numbered list, each with how to settle it`];
  const level = lines[q].match(/^#+/)[0].length;
  const end = lines.findIndex((l, i) => i > q && /^#+\s/.test(l) && l.match(/^#+/)[0].length <= level);
  const body = lines.slice(q + 1, end < 0 ? lines.length : end);
  const items = listItems(body, q + 1).filter((it) => !WAIVED.test(it.text));
  if (!items.length && !body.some((l) => l.trim())) out.push(`${file}:${q + 1} the open-questions list is empty: list them, or say there are none`);
  return [...out, ...items.map((it) => (!it.numbered ? `${file}:${it.line} number the open questions (1. 2. ...)` : SETTLE.test(it.text) ? null : `${file}:${it.line} say how to settle it`)).filter(Boolean)];
}
export const handoverFileGaps = (v) => invRoots(v).flatMap((d) => {
  const f = jp(d, 'HANDOVER.md');
  return v.files.includes(f) ? handoverGaps(v.read(f), f) : unwaived(v, d, 'handover', [`${f}: missing; keep the Limits and the numbered open questions there`]);
});

/** No tests/test_verify.py proving verify.py fails on a changed and on a missing capture. */
export function verifyTestGaps(v) {
  return capRoots(v).flatMap((d) => {
    const tool = jp(d, 'tools/verify.py');
    const tp = jp(d, 'tests/test_verify.py');
    if (!v.files.includes(tool)) return [`${tool}: missing; add a verify script that fails on a missing or changed capture`];
    if (!v.files.includes(tp)) return [`${tp}: missing; prove verify.py fails on a changed and on a missing capture`];
    const names = [...v.read(tp).matchAll(/^\s*def\s+(test_\w+)/gm)].map((m) => m[1]);
    const out = names.some((n) => /chang|modif|tamper|alter|edit|mismatch/i.test(n)) ? [] : [`${tp}: no test that a changed capture fails: add one`];
    return names.some((n) => /missing|delet|remov|absent|gone/i.test(n)) ? out : [...out, `${tp}: no test that a missing capture fails: add one`];
  });
}

// ---------- extension ----------

const extManifests = (v) => v.files.filter((f) => baseOf(f) === 'manifest.json' && json(v.read(f))?.manifest_version === 3);
/** The folder an extension is packaged from: the nearest one at or above its manifest with a
 *  package.json (the source may sit in src/, public/ or elsewhere), else the folder above src/. */
function extRootOf(v, manifest) {
  for (let d = dirOf(manifest); ; d = dirOf(d)) {
    if (v.files.includes(jp(d, 'package.json'))) return d;
    if (!d) break;
  }
  return baseOf(dirOf(manifest)) === 'src' ? dirOf(dirOf(manifest)) : dirOf(manifest);
}
/** [folder, source folder] of each MV3 extension. */
const extRoots = (v) => uniq(extManifests(v).map((m) => `${extRootOf(v, m)}\n${dirOf(m)}`)).map((x) => x.split('\n'));
const writesZip = (t) => /\.zip\b/.test(t) && /\b(tar|archiver|jszip|adm-zip|AdmZip|git archive|ZipFile|zip -r)\b/i.test(t);

/** /release/ not ignored (anchored), a package script without SHA256SUMS, a release without it. */
export function extReleaseGaps(v) {
  return extRoots(v).flatMap(([d, src]) => {
    const out = ignoreGaps(v, d, [['release/x.zip', true, 'ignore /release/', 'release'], ['src/release/x.js', false, 'release/ is not anchored: write /release/', 'release']]);
    const own = pick(v, /\.([cm]?js|ts|ps1|sh|ya?ml)$/i).filter((f) => inDir(d, f) && (src === d || !under(src, dirOf(f))));
    const packers = own.filter((f) => writesZip(v.read(f)));
    if (!packers.length) out.push(...unwaived(v, d, 'ext-release', [`${jp(d, 'scripts/package.mjs')}: no package script: add one that zips src/ and writes SHA256SUMS beside the zip`]));
    out.push(...packers.filter((f) => !/SHA256SUMS/.test(v.read(f)) && !WAIVED.test(v.read(f))).map((f) => `${f}: writes the zip without SHA256SUMS beside it: add it`));
    return [...out, ...grep(own, (l) => /\bgh\s+release\s+create\b/.test(l) && !/SHA256SUMS|\*/.test(l), v.read).map((x) => `${x}  -> upload SHA256SUMS with the zip`)];
  });
}

// ---------- the tests ----------

const PRESENT = {
  powershell: [() => FILES.some((f) => /\.(ps1|psm1)$/i.test(f)), 'no .ps1 or .psm1 file'],
  python: [() => FILES.some((f) => f.endsWith('.py')), 'no .py file'],
  node: [() => FILES.some((f) => baseOf(f) === 'package.json'), 'no package.json'],
  godot: [() => godotRoots(REAL).length > 0, 'no project.godot'],
  investigation: [() => invRoots(REAL).length > 0, 'no findings/ or captures/ folder'],
  extension: [() => extRoots(REAL).length > 0, 'no MV3 manifest.json'],
};
const when = (stack) => ({ skip: PRESENT[stack][0]() ? false : PRESENT[stack][1] });
const bad = (list) => assert.deepEqual(list, []);
const at = (f, list) => list.map((x) => `${f}:${x}`);

test('[ps51-compat] .ps1/.psm1 stay ASCII and 5.1-compatible (no BOM, no 6+/7-only syntax)', when('powershell'), () => {
  const defined = psDefined(REAL);
  bad(psFiles(REAL).flatMap((f) => at(f, ps51Faults(read(f), defined))));
});
test('[ps-eol] .cmd/.bat are CRLF; .ps1/.psm1/.psd1 keep one ending per extension, as .gitattributes says', when('powershell'), () => bad(eolFaults(REAL)));
test('[ps-scope-colon] strings write "${name}:", never "$name:"', when('powershell'), () => {
  bad(psGrep(REAL, psFiles(REAL, false), scopeColon, 'write "${name}:"; "$name:" parses as a scope qualifier'));
});
test('[ps-json-pipe] ConvertFrom-Json output is assigned before it is iterated', when('powershell'), () => {
  bad(psGrep(REAL, psFiles(REAL, false), jsonPipe, 'assign it first ($x = ... | ConvertFrom-Json), then iterate @($x)'));
});
test('[ps-like-bracket] no -like pattern holds a literal [', when('powershell'), () => {
  bad(psGrep(REAL, psFiles(REAL, false), likeBracket, "match it with .StartsWith() or Select-String -SimpleMatch ([ is a wildcard class)"));
});
test('[ps-hash] scripts hash with [Security.Cryptography.SHA256], not Get-FileHash', when('powershell'), () => {
  bad(psGrep(REAL, psFiles(REAL, false), fileHash, '[Security.Cryptography.SHA256]::Create().ComputeHash(...); Get-FileHash is missing under 7\'s module path'));
});
test('[ps-tar] tar is called as $env:SystemRoot\\System32\\tar.exe', when('powershell'), () => {
  bad(psGrep(REAL, psFiles(REAL, false), bareTar, '& "$env:SystemRoot\\System32\\tar.exe" (Git Bash puts GNU tar first on PATH)'));
});
test('[ps-open-url] URLs open with Start-Process, not cmd /c start', when('powershell'), () => {
  bad(psGrep(REAL, psFiles(REAL, false), cmdStart, 'Start-Process $url'));
});
test('[ps-launcher] a PowerShell tool ships Start <Name>.cmd running powershell -NoProfile -ExecutionPolicy Bypass -File <slug>.ps1', when('powershell'), () => bad(launcherGaps(REAL)));
test('[pester-34] Pester tests use 3.4 syntax; CI pins 3.4.0 and runs them with shell: powershell', when('powershell'), () => {
  const tests = REAL.files.filter((f) => /\.Tests\.ps1$/i.test(f));
  const roots = psTestRoots(REAL);
  const ci = workflows(REAL).filter((f) => roots.includes(repoOf(f)));
  bad([...psGrep(REAL, tests, pester5, 'Pester 3.4 syntax: Should Be, Should Throw'), ...ci.flatMap((f) => at(f, pesterCiGaps(read(f), runnerPins(REAL, repoOf(f)))))]);
});
test('[ps-run-tests] tools/run-tests.ps1 runs Pester and fails on non-ASCII bytes', when('powershell'), () => bad(runTestGaps(REAL)));
test('[ps-release] a PowerShell tool releases with one script: clean tree, bump, test, tag, zip, SHA256SUMS, publish', when('powershell'), () => bad(releaseGaps(REAL)));
test('[gh-fetch-tags] git fetch --tags follows gh release create', when('powershell'), () => {
  bad(psFiles(REAL, false).flatMap((f) => at(f, fetchTagsGaps(read(f)))));
});

test('[py-cli-shape] the entry point is in [project.scripts]; cli.py holds the commands, core.py pure logic', when('python'), () => bad(cliShapeGaps(REAL)));
test('[py-version] one version carrier: __version__ in the package, read by dynamic = ["version"]', when('python'), () => bad(versionGaps(REAL)));
test('[py-doctor] the CLI has a doctor command printing version, Python version and app home', when('python'), () => bad(doctorGaps(REAL)));
test('[py-test-home] an autouse conftest fixture points the app home at tmp_path', when('python'), () => bad(testHomeGaps(REAL)));
test('[py-network-mark] network tests are skipped by default (addopts -m "not network", marker declared)', when('python'), () => bad(networkMarkGaps(REAL)));
test('[py-unbuffered] Python containers set PYTHONUNBUFFERED=1', when('python'), () => bad(unbufferedGaps(REAL)));
test('[py-exe-release] no built exe in git; an exe build writes SHA256SUMS', when('python'), () => bad(exeGaps(REAL)));
test('[py-tag-version] the tag release fails when the tag differs from __version__', when('python'), () => bad(tagVersionGaps(REAL)));
test('[py-gitignore] /.venv/ /venv/ /build/ /dist/ are anchored; __pycache__/, .pytest_cache/, *.egg-info/ are ignored', when('python'), () => bad(pyIgnoreGaps(REAL)));

test('[node-scripts] a TypeScript package has build, typecheck (tsc --noEmit), test and smoke, lint apart', when('node'), () => {
  bad(scriptRoots(REAL).flatMap((d) => packageGaps(REAL, d).map((g) => `${jp(d, 'package.json')}:${lineOf(read(jp(d, 'package.json')), '"scripts"')} ${g}`)));
});
test('[npm-workspaces] dependencies on workspace packages are "*"', when('node'), () => bad(workspaceGaps(REAL)));
test('[tsconfig-include] every tsconfig.json has an include', when('node'), () => bad(includeGaps(REAL)));
test('[node-gitignore] /dist/ is anchored, nested outputs listed, *.tsbuildinfo and coverage/ ignored', when('node'), () => bad(nodeIgnoreGaps(REAL)));
test('[mcp-stdout] a stdio MCP server keeps stdout for the protocol and logs to stderr with a [name] prefix', when('node'), () => bad(mcpStdoutGaps(REAL)));
test('[tsx-one-process] TypeScript servers start as node --import tsx, never through npx tsx', when('node'), () => bad(tsxGaps(REAL)));
test('[vite-build-typecheck] a Vite + TypeScript build typechecks first (tsc -b && vite build)', when('node'), () => {
  bad(nodeRoots(REAL).filter((d) => hasTsconfig(REAL, d)).flatMap((d) => [viteBuildGap(pkgOf(REAL, d))].filter(Boolean).map((g) => `${jp(d, 'package.json')}:${lineOf(read(jp(d, 'package.json')), '"build"')} ${g}`)));
});
test('[tailwind-import-order] external @import lines come before @import "tailwindcss"', when('node'), () => {
  bad(pick(REAL, /\.(css|pcss|postcss)$/i).flatMap((f) => at(f, tailwindOrder(read(f)))));
});

test('[godot-csproj] the csproj excludes .worktrees/ with <Compile Remove>', when('godot'), () => bad(csprojGaps(REAL)));
test('[godot-dev-tools] scripts/dev/ holds a DevRunner (--smoke --seed, --shots) and there is a TestRunner scene', when('godot'), () => bad(devToolGaps(REAL)));
test('[godot-res-refs] every res:// reference resolves to a tracked file', when('godot'), () => bad(resGaps(REAL)));
test('[godot-version] the version lives in project.godot (config/version)', when('godot'), () => bad(godotVersionGaps(REAL)));
test('[godot-gitignore] .godot/, .mono/, bin/, obj/, /export/ and *.pck are ignored', when('godot'), () => bad(godotIgnoreGaps(REAL)));
test('[godot-eol-tool] tools/ holds a line-ending check', when('godot'), () => bad(eolToolGaps(REAL)));

test('[capture-manifest] every capture has a MANIFEST.json entry with path, source, captured and sha256', when('investigation'), () => bad(manifestGaps(REAL)));
test('[manifest-tracked] captures/MANIFEST.json is tracked and never ignored', when('investigation'), () => bad(manifestTrackGaps(REAL)));
test('[vendor-captures] captures/vendor/ is ignored, holds nothing tracked, and CI fails if it does', when('investigation'), () => bad(vendorGaps(REAL)));
test('[handover] HANDOVER.md has a Limits section and numbered open questions, each with how to settle it', when('investigation'), () => bad(handoverFileGaps(REAL)));
test('[verify-tests] tests/test_verify.py proves verify.py fails on a changed and on a missing capture', when('investigation'), () => bad(verifyTestGaps(REAL)));

test('[ext-release] the package script writes SHA256SUMS beside the zip, both are released, /release/ is ignored', when('extension'), () => bad(extReleaseGaps(REAL)));

// ---------- the self-test ----------

const one = (text) => withRaw(psLines(text)[0], text.split('\n')[0]);
function selfTestPowershellLines() {
  assert.equal(ps51Faults('Write-Host "caf\u00e9"\n').length, 1, '[ps51-compat] non-ASCII');
  assert.equal(ps51Faults('$a = $b ?? 1\n').length, 1, '[ps51-compat] a 7-only operator');
  assert.deepEqual(ps51Faults('Write-Host ("caf" + [char]0xE9)\n$x = "a && b" # c && d\n$utf8NoBom = New-Object Text.UTF8Encoding $false\n'), []);
  assert.equal(ps51Faults('Set-Content $p $s -Encoding utf8NoBOM\n').length, 1, '[ps51-compat] a 6+ encoding name');
  assert.equal(ps51Faults('$ok = Test-Json -Json $s\n').length, 1, '[ps51-compat] a 7-only cmdlet');
  assert.deepEqual(ps51Faults('$script:Utf8NoBom = New-Object Text.UTF8Encoding($false)\n$o.TestJson = 1\n'), [], 'a variable or member name');
  assert.deepEqual(ps51Faults('function Test-Json { param($s) }\n$ok = Test-Json $s\n', new Set(['test-json'])), [], 'a function the project defines');
  assert.deepEqual(ps51Faults('#requires -Version 7.2\n$a = $b ?? 1\n'), [], 'a pwsh 7 only script');
  assert.equal(eolFaults(fake({ 'Start A.cmd': 'a\nb\n', 'a.ps1': 'x\r\n', 'b.ps1': 'y\n' })).length, 2, '[ps-eol]');
  assert.deepEqual(eolFaults(fake({ 'Start A.cmd': 'a\r\nb\r\n', 'a.ps1': 'x\n', 'b.ps1': 'y\n' })), []);
  assert.ok(scopeColon(one('Write-Host "$name: done"')), '[ps-scope-colon]');
  assert.ok(!scopeColon(one('Write-Host "${name}: $env:TEMP" \'$x: raw\'')));
  assert.ok(jsonPipe(one('Get-Content a -Raw | ConvertFrom-Json | ForEach-Object { $_ }')), '[ps-json-pipe]');
  const two = psLines('$x | ConvertFrom-Json |\n  Where-Object { $_.a }');
  assert.ok(jsonPipe(two[0], two[1]), '[ps-json-pipe] across lines');
  assert.ok(!jsonPipe(one('$all = Get-Content a -Raw | ConvertFrom-Json')) && !jsonPipe(one('(Get-Content a | ConvertFrom-Json) | ForEach-Object { $_ }')));
  assert.ok(likeBracket(one("if ($l -like '## [*') {}")), '[ps-like-bracket]');
  assert.ok(!likeBracket(one("if ($l.StartsWith('## [')) {}")) && !likeBracket(one("if ($l -like '## `[*') {}")));
  assert.ok(fileHash(one('$h = Get-FileHash $p')), '[ps-hash]');
  assert.ok(!fileHash(one('$sha = [Security.Cryptography.SHA256]::Create() # not Get-FileHash')));
  assert.ok(bareTar(one('tar -a -c -f out.zip *')) && bareTar(one('& tar -x -f a.zip')), '[ps-tar]');
  assert.ok(!bareTar(one('& "$env:SystemRoot\\System32\\tar.exe" -a -c -f out.zip *')) && !bareTar(one('$tar = 1')));
  assert.ok(cmdStart(one('cmd /c start $url')), '[ps-open-url]');
  assert.ok(!cmdStart(one('Start-Process $url # not cmd /c start')));
  assert.ok(pester5(one('$x | Should -Be 1')), '[pester-34]');
  assert.ok(!pester5(one('$x | Should Be 1')));
  assert.equal(fetchTagsGaps('gh release create v1 a.zip\n').length, 1, '[gh-fetch-tags]');
  assert.deepEqual(fetchTagsGaps('gh release create v1 a.zip\ngit fetch --tags\n'), []);
  assert.deepEqual(psGrep(fake({ 'a.ps1': '$h = Get-FileHash $p # stack-rules: runs only on 5.1 alone' }), ['a.ps1'], fileHash, 'x'), [], 'a waived line');
}

const RELEASE_PS = 'param([string]$Version)\nif (git status --porcelain) { throw }\n[IO.File]::WriteAllText($p, $Version)\n& ./tools/run-tests.ps1\ngit tag -a $Version\ngit archive -o a.zip HEAD\n$s = "SHA256SUMS"\ngh release create $Version a.zip $s\ngit fetch --tags\n';
function selfTestPowershellLayout() {
  const tool = { 't.ps1': '', 'lib/A.psm1': 'Set-StrictMode -Version 2.0\n' };
  assert.equal(launcherGaps(fake(tool)).length, 1, '[ps-launcher] missing');
  assert.deepEqual(launcherGaps(fake({ 'checks/lib/A.psm1': '', 'checks/Run-Checks.ps1': '', 'checks/Run Checks.cmd': '' })), [], 'a helper subfolder is not a tool');
  assert.ok(CONFIG.skip.test('corpus/a/b.ps1') && CONFIG.skip.test('tests/fixtures/x.ps1') && !CONFIG.skip.test('lib/a.ps1'), 'data folders are left out');
  assert.equal(launcherGaps(fake({ ...tool, 'Start T.cmd': '@echo off\r\npowershell -File "%~dp0x.ps1"\r\n' })).length, 2, '[ps-launcher] flags and target');
  assert.deepEqual(launcherGaps(fake({ ...tool, 'Start T.cmd': '@echo off\r\npowershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0t.ps1" %*\r\n' })), []);
  assert.equal(pesterCiGaps('jobs:\n  t:\n    steps:\n      - run: Invoke-Pester\n').length, 2, '[pester-34] CI');
  assert.deepEqual(pesterCiGaps('jobs:\n  t:\n    steps:\n      - name: test\n        shell: powershell\n        run: |\n          Install-Module Pester -RequiredVersion 3.4.0\n          ./tools/run-tests.ps1\n'), []);
  assert.equal(runTestGaps(fake({ 'tests/A.Tests.ps1': '' })).length, 1, '[ps-run-tests]');
  assert.deepEqual(runTestGaps(fake({ 'tests/A.Tests.ps1': '', 'tools/run-tests.ps1': 'Invoke-Pester\n$bad = $bytes | Where-Object { $_ -gt 127 }\n' })), []);
  assert.equal(releaseGaps(fake(tool)).length, 1, '[ps-release] missing');
  assert.equal(releaseGaps(fake({ ...tool, 'tools/build-release.ps1': RELEASE_PS.replace('$s = "SHA256SUMS"\n', '') })).length, 1, '[ps-release] a step');
  assert.deepEqual(releaseGaps(fake({ ...tool, 'tools/build-release.ps1': RELEASE_PS })), []);
}

// Shapes that once raised false alarms on real projects; each must pass.
function selfTestFalseAlarms() {
  const tool = { 't.ps1': '', 'lib/A.psm1': 'Set-StrictMode -Version 2.0\n', 'README.md': '' };
  const launch = '@echo off\r\npowershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0t.ps1" %*\r\n';
  assert.deepEqual(launcherGaps(fake({ ...tool, 'start.cmd': launch })), [], 'a launcher by another name');
  assert.deepEqual(launcherGaps(fake({ ...tool, 'start.cmd': launch, 'Start Web.cmd': 'node server.mjs\r\npowershell -NoProfile -Command "exit 0"\r\n' })), [], 'a node launcher that probes with powershell');
  assert.deepEqual(pesterCiGaps('jobs:\n  t:\n    steps:\n      - name: test\n        shell: powershell\n        run: ./tools/run-tests.ps1\n', true), [], 'the runner pins Pester');
  const enc = { 'tests/A.Tests.ps1': '', 'tests/Encoding.Tests.ps1': '$bad = $bytes | Where-Object { $_ -gt 127 }\n', 'tools/run-tests.ps1': 'Invoke-Pester\n' };
  assert.deepEqual(runTestGaps(fake(enc)), [], 'the ASCII scan in a Pester file the runner runs');
  const zipped = RELEASE_PS.replace('git archive -o a.zip HEAD', '$null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $f, $name)');
  assert.deepEqual(releaseGaps(fake({ ...tool, 'tools/build-release.ps1': zipped })), [], 'a zip written entry by entry');
  const ext = { 'package.json': '{}', 'public/manifest.json': '{ "manifest_version": 3 }', '.gitignore': '/release/\n', 'scripts/package.mjs': 'tar -a -c -f release/x.zip\n// SHA256SUMS\n' };
  assert.deepEqual(extReleaseGaps(fake(ext)), [], 'an extension whose source is public/');
  const { 'scenes/dev/TestRunner.tscn': _scene, ...noScene } = GOOD_GODOT;
  assert.deepEqual(devToolGaps(fake({ ...noScene, 'scripts/dev/TestRunner.cs': '' })), [], 'a TestRunner script');
  assert.deepEqual(scriptGaps({ scripts: { build: 'tsc', 'type-check': 'tsc --noEmit', test: 'x', smoke: 'y' } }), [], 'type-check spelled with a dash');
  assert.deepEqual(ignoreGaps(fake({ 'a.py': '' }), '', [['src/venv/x.py', false, 'anchor', 'venv']]), [], 'no .gitignore and nothing that must be ignored');
}

const PYPROJECT = '[project]\nname = "app"\ndynamic = ["version"]\n\n[project.scripts]\napp = "app.cli:app"\n\n[tool.setuptools.dynamic]\nversion = { attr = "app.__version__" }\n\n[tool.pytest.ini_options]\naddopts = "-m \'not network\'"\nmarkers = ["network: needs the internet"]\n';
const GOOD_PY = {
  'pyproject.toml': PYPROJECT, 'src/app/__init__.py': '__version__ = "1.0.0"\n',
  'src/app/cli.py': 'import sys\nfrom . import __version__\n\ndef doctor():\n    print(__version__, sys.version, home())\n',
  'src/app/core.py': 'import os\n\ndef home():\n    return os.environ.get("APP_HOME")\n',
  'tests/conftest.py': '@pytest.fixture(autouse=True)\ndef h(tmp_path, monkeypatch):\n    monkeypatch.setenv("APP_HOME", str(tmp_path))\n',
  'tests/test_net.py': 'import requests\n', '.gitignore': '/.venv/\n__pycache__/\n.pytest_cache/\n*.egg-info/\n',
};
function selfTestPython() {
  const good = fake(GOOD_PY);
  for (const check of [cliShapeGaps, versionGaps, doctorGaps, testHomeGaps, networkMarkGaps, tagVersionGaps, pyIgnoreGaps]) assert.deepEqual(check(good), [], check.name);
  assert.equal(cliShapeGaps(fake({ ...GOOD_PY, 'src/app/core.py': 'print("x")\n' })).length, 1, '[py-cli-shape]');
  assert.equal(versionGaps(fake({ ...GOOD_PY, 'pyproject.toml': PYPROJECT.replace('dynamic = ["version"]', 'version = "1.0.0"') })).length, 1, '[py-version]');
  assert.equal(doctorGaps(fake({ ...GOOD_PY, 'src/app/cli.py': 'def hello():\n    pass\n' })).length, 1, '[py-doctor]');
  assert.equal(testHomeGaps(fake({ ...GOOD_PY, 'tests/conftest.py': 'import pytest\n' })).length, 1, '[py-test-home]');
  assert.equal(networkMarkGaps(fake({ ...GOOD_PY, 'pyproject.toml': PYPROJECT.split('[tool.pytest')[0] })).length, 2, '[py-network-mark]');
  assert.equal(unbufferedGaps(fake({ Dockerfile: 'FROM python:3.12\nCMD ["python", "app.py"]\n' })).length, 1, '[py-unbuffered]');
  assert.deepEqual(unbufferedGaps(fake({ Dockerfile: 'FROM python:3.12\nENV PYTHONUNBUFFERED=1\n' })), []);
  assert.equal(exeGaps(fake({ 'dist/app.exe': '', 'release.ps1': 'pyinstaller app.spec\ngh release create $v dist/app.exe\n' })).length, 2, '[py-exe-release]');
  assert.equal(exeGaps(fake({ '.github/workflows/r.yml': '      - run: python -m PyInstaller app.spec\n      - uses: softprops/action-gh-release@x\n' })).length, 1, '[py-exe-release] a workflow');
  assert.deepEqual(exeGaps(fake({ 'release.ps1': 'pyinstaller app.spec\n$sums = "SHA256SUMS"\ngh release create $v a.exe $sums\n', 'build.ps1': 'pyinstaller app.spec\n' })), [], 'a local build ships nothing');
  const release = 'on:\n  push:\n    tags: ["v*"]\njobs:\n  r:\n    steps:\n      - run: python -m build\n';
  assert.equal(tagVersionGaps(fake({ ...GOOD_PY, '.github/workflows/release.yml': release })).length, 1, '[py-tag-version]');
  assert.deepEqual(tagVersionGaps(fake({ ...GOOD_PY, '.github/workflows/release.yml': `${release}      - run: python -c "import app; assert app.__version__ == '\${{ github.ref_name }}'[1:]"\n` })), []);
  assert.equal(pyIgnoreGaps(fake({ ...GOOD_PY, '.gitignore': 'venv/\n__pycache__/\n.pytest_cache/\n*.egg-info/\n' })).length, 2, '[py-gitignore] venv/ unanchored, no /.venv/');
}

function selfTestNode() {
  assert.deepEqual(scriptGaps({ scripts: { build: 'tsc', typecheck: 'tsc --noEmit', test: 'npm run build && node --test dist/', smoke: 'node s.mjs' } }), []);
  assert.equal(scriptGaps({ scripts: { build: 'tsc && eslint .', typecheck: 'tsc', test: 'node --test dist/' } }).length, 3, '[node-scripts]');
  const full = { build: 'tsc', typecheck: 'tsc -p .', test: 'vitest run', smoke: 'node s.mjs' };
  assert.deepEqual(scriptGaps({ scripts: full }, true), [], 'noEmit set in tsconfig');
  const nested = fake({ 'package.json': JSON.stringify({ scripts: full }), 'tsconfig.json': '{ "compilerOptions": { "noEmit": true } }', 'web/package.json': '{ "scripts": { "build": "vite build" } }', 'web/tsconfig.json': '{}' });
  assert.deepEqual(scriptRoots(nested), [''], 'a sub-package the parent drives');
  const sub = { build: 'vite build', typecheck: 'tsc --noEmit', test: 'vitest run' };
  const tool = (extra) => fake({ 'package.json': JSON.stringify({ scripts: { test: 'x', ...extra } }), 'ui-src/package.json': JSON.stringify({ scripts: sub }), 'ui-src/tsconfig.json': '{}' });
  assert.deepEqual(packageGaps(tool({ smoke: 'node scripts/smoke.mjs' }), 'ui-src'), [], 'the project root has the smoke script');
  assert.deepEqual(packageGaps(tool({}), 'ui-src'), ['add a "smoke" script']);
  assert.deepEqual(packageGaps(fake({ 'scripts/smoke.ps1': '', 'ui-src/package.json': JSON.stringify({ scripts: sub }) }), 'ui-src'), [], 'a scripts/smoke.* entry');
  assert.deepEqual(nodeIgnoreGaps(fake({ 'package.json': '{ "scripts": { "build": "tsc --noEmit && vite build" } }', 'tsconfig.json': '{}', 'vite.config.ts': "build: { outDir: '../ui' }", '.gitignore': 'node_modules/\n' })), [], 'vite builds elsewhere; tsc writes no build info');
  const ws = (ver) => fake({ 'package.json': JSON.stringify({ workspaces: ['packages/*'], dependencies: { b: ver } }), 'packages/b/package.json': '{ "name": "b" }' });
  assert.equal(workspaceGaps(ws('1.0.0')).length, 1, '[npm-workspaces]');
  assert.deepEqual(workspaceGaps(ws('*')), []);
  assert.equal(includeGaps(fake({ 'tsconfig.json': '{ "compilerOptions": {} }' })).length, 1, '[tsconfig-include]');
  assert.deepEqual(includeGaps(fake({ 'tsconfig.json': '{ "extends": "./tsconfig.base.json" }', 'tsconfig.base.json': '{\n  // shared\n  "include": ["src"],\n}' })), []);
  const vite = '{ "scripts": { "build": "vite build" } }';
  assert.equal(nodeIgnoreGaps(fake({ 'package.json': vite, '.gitignore': 'dist/\n' })).length, 1, '[node-gitignore]');
  assert.deepEqual(nodeIgnoreGaps(fake({ 'package.json': vite, '.gitignore': '/dist/\n' })), []);
  const mcp = (src) => fake({ 'package.json': '{ "dependencies": { "@modelcontextprotocol/sdk": "1.0.0" } }', 'src/server.ts': src });
  assert.equal(mcpStdoutGaps(mcp('new StdioServerTransport();\nconsole.log("hi");\nconsole.error("boom");\n')).length, 2, '[mcp-stdout]');
  assert.deepEqual(mcpStdoutGaps(mcp('new StdioServerTransport();\nconsole.error("[app] boom");\n')), []);
  assert.equal(tsxGaps(fake({ 'package.json': '{ "scripts": { "start": "npx tsx src/server.ts" } }' })).length, 1, '[tsx-one-process]');
  assert.deepEqual(tsxGaps(fake({ 'package.json': '{ "scripts": { "start": "node --import tsx src/server.ts" } }' })), []);
  assert.ok(viteBuildGap({ devDependencies: { vite: '8.0.0' }, scripts: { build: 'vite build' } }), '[vite-build-typecheck]');
  assert.equal(viteBuildGap({ devDependencies: { vite: '8.0.0' }, scripts: { build: 'tsc -b && vite build' } }), null);
  assert.equal(tailwindOrder('@import "tailwindcss";\n@import url("https://fonts.example/a.css");\n').length, 1, '[tailwind-import-order]');
  assert.deepEqual(tailwindOrder('@import url("https://fonts.example/a.css");\n@import "tailwindcss";\n@import "./tokens.css";\n'), []);
}

const GOOD_GODOT = {
  'project.godot': '[application]\nconfig/version="1.0.0"\nrun/main_scene="res://scenes/main.tscn"\n',
  'scenes/main.tscn': '[ext_resource type="Script" path="res://scripts/Main.cs"]\n[ext_resource path="res://art/Tree One.glb"]\n', 'art/Tree One.glb': '',
  'scripts/Main.cs': 'GD.Load("res://scenes/" + name);\nvar s = GD.Load<PackedScene>("res://scenes/main.tscn");\n/// Writes res://docs/report.md at run time.\n'
    + 'using var f = FileAccess.Open("res://docs/report.md", FileAccess.ModeFlags.Write);\nvar dir = DirAccess.Open("res://docs");\n',
  'game.csproj': '<ItemGroup><Compile Remove=".worktrees/**" /></ItemGroup>', 'scripts/dev/DevRunner.cs': '// --smoke --seed N',
  'scripts/dev/DevRunner.Shots.cs': 'partial class DevRunner { // --shots <dir>\n}',
  'scenes/dev/TestRunner.tscn': '', 'tools/check-eol.mjs': '// fails on CRLF', '.gitignore': '.godot/\n.mono/\nbin/\nobj/\n/export/\n*.pck\n',
};
function selfTestGodot() {
  const good = fake(GOOD_GODOT);
  for (const check of [csprojGaps, devToolGaps, resGaps, godotVersionGaps, godotIgnoreGaps, eolToolGaps]) assert.deepEqual(check(good), [], check.name);
  assert.equal(csprojGaps(fake({ ...GOOD_GODOT, 'game.csproj': '<Project />' })).length, 1, '[godot-csproj]');
  assert.equal(devToolGaps(fake({ ...GOOD_GODOT, 'scripts/dev/DevRunner.cs': '// --smoke' })).length, 1, '[godot-dev-tools] --seed in no part');
  assert.equal(resGaps(fake({ ...GOOD_GODOT, 'scenes/main.tscn': '[ext_resource path="res://scripts/Gone.cs"]\n' })).length, 1, '[godot-res-refs]');
  assert.equal(resGaps(fake({ ...GOOD_GODOT, 'scripts/Main.cs': 'var m = ResourceLoader.Load<Material>("res://art/gone.tres");\n' })).length, 1, '[godot-res-refs] a load');
  assert.equal(godotVersionGaps(fake({ ...GOOD_GODOT, 'project.godot': '[application]\nconfig/name="x"\n' })).length, 1, '[godot-version]');
  assert.equal(godotIgnoreGaps(fake({ ...GOOD_GODOT, '.gitignore': '.godot/\n.mono/\nbin/\nobj/\n/export/\n' })).length, 1, '[godot-gitignore]');
  assert.equal(eolToolGaps(fake({ ...GOOD_GODOT, 'tools/check-eol.mjs': '// formats' })).length, 1, '[godot-eol-tool]');
}

const ENTRY_OK = { path: 'a.txt', source: 'https://example.com/a', captured: '2026-11-01', sha256: 'a'.repeat(64) };
const GOOD_INV = {
  'captures/a.txt': 'x', 'captures/MANIFEST.json': JSON.stringify({ files: [ENTRY_OK] }, null, 2), '.gitignore': '/captures/vendor/\n',
  '.github/workflows/ci.yml': 'jobs:\n  t:\n    steps:\n      - run: test -z "$(git ls-files captures/vendor)"\n',
  'HANDOVER.md': '## Limits\n- one machine\n\n## Open questions\n1. Why? Settle it with a control run.\n',
  'tools/verify.py': '', 'tests/test_verify.py': 'def test_changed_capture_fails():\n    pass\ndef test_missing_capture_fails():\n    pass\n',
};
function selfTestInvestigation() {
  const good = fake(GOOD_INV);
  for (const check of [manifestGaps, manifestTrackGaps, vendorGaps, handoverFileGaps, verifyTestGaps]) assert.deepEqual(check(good), [], check.name);
  assert.equal(manifestGaps(fake({ ...GOOD_INV, 'captures/b.txt': 'y' })).length, 1, '[capture-manifest] unlisted');
  assert.equal(manifestGaps(fake({ ...GOOD_INV, 'captures/MANIFEST.json': JSON.stringify([{ path: 'a.txt' }]) })).length, 3, '[capture-manifest] fields');
  assert.equal(manifestTrackGaps(fake({ ...GOOD_INV, '.gitignore': '/captures/vendor/\nMANIFEST.json\n' })).length, 1, '[manifest-tracked]');
  assert.equal(manifestTrackGaps(fake(GOOD_INV, ['captures/a.txt'])).length, 1, '[manifest-tracked] untracked');
  assert.equal(vendorGaps(fake({ ...GOOD_INV, '.gitignore': '' }, [...Object.keys(GOOD_INV), 'captures/vendor/x.bin'])).length, 2, '[vendor-captures]');
  assert.equal(handoverGaps('## Open questions\n- Why?\n2. How? no plan\n', 'H.md').length, 3, '[handover]');
  assert.equal(verifyTestGaps(fake({ ...GOOD_INV, 'tests/test_verify.py': 'def test_changed_capture_fails():\n    pass\n' })).length, 1, '[verify-tests]');
}

const GOOD_EXT = {
  'src/manifest.json': '{ "manifest_version": 3 }', '.gitignore': '/release/\n',
  'scripts/package.mjs': 'execFileSync("tar", ["-a", "-c", "-f", "../release/x.zip", "."]);\nwriteFileSync("release/SHA256SUMS", sums);\n',
};
function selfTestExtension() {
  assert.deepEqual(extReleaseGaps(fake(GOOD_EXT)), []);
  assert.equal(extReleaseGaps(fake({ ...GOOD_EXT, 'scripts/package.mjs': GOOD_EXT['scripts/package.mjs'].split('\n')[0] })).length, 1, '[ext-release] no SHA256SUMS');
  assert.equal(extReleaseGaps(fake({ ...GOOD_EXT, '.gitignore': 'release/\n' })).length, 1, '[ext-release] unanchored');
  assert.equal(extReleaseGaps(fake({ ...GOOD_EXT, 'release.yml': 'run: gh release create v1 release/x.zip\n' })).length, 1, '[ext-release] the release');
}

test('each stack rule catches its case and leaves the right form alone (the check itself works)', () => {
  const tar = (l) => /\btar\b/.test(l);
  assert.deepEqual(grep(['tools/lint-release.ps1'], tar, () => "if ($l -match 'tar -a') { $n++ }"), [], 'a guard spells its pattern');
  assert.equal(grep(['tools/build.ps1'], tar, () => "if ($l -match 'tar -a') { $n++ }").length, 1, 'outside a guard file it is a use');
  assert.ok(isIgnored([{ ...parseIgnore('dist/'), base: '' }], 'src/dist/a.js') && !isIgnored([{ ...parseIgnore('/dist/'), base: '' }], 'src/dist/a.js'));
  assert.ok(!isIgnored(['/data/*', '!/data/README.md'].map((l) => ({ ...parseIgnore(l), base: '' })), 'data/README.md'));
  assert.ok(isIgnored([{ ...parseIgnore('*.py[co]'), base: '' }], 'a/b.pyc') && !isIgnored([{ ...parseIgnore('*.py[co]'), base: '' }], 'a/b.pyd'));
  selfTestPowershellLines();
  selfTestPowershellLayout();
  selfTestFalseAlarms();
  selfTestPython();
  selfTestNode();
  selfTestGodot();
  selfTestInvestigation();
  selfTestExtension();
});
