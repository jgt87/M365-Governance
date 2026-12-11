// Decision log check (docs/09 §8). A project keeps its settled decisions in DECISIONS.md at its
// root, one entry each, and every other file cites an entry by its id (D-001) instead of restating
// it: a `/* design: D-004 */` mark, a `ui-rules: D-004` waiver, an "acceptRules" reason, a line in
// DESIGN.md or AGENTS.md. Read-only.
//
//   node scripts/decisions.mjs [<project>]          check the log and every citation of it
//   node scripts/decisions.mjs [<project>] --list   the active entries, one line each
//
// Findings, one a line, "[tag] file:line what":
//   [decision-entry]  an entry lacks Date (YYYY-MM-DD), By (operator or agent), Intent or
//                     Decision, has no status (active, replaced, dropped), repeats an id, or is
//                     replaced without a "Replaced by" that names an existing entry
//   [decision-cite]   a file cites an id with no entry, or one that is no longer active (cite the
//                     entry that replaced it; CHANGELOG.md may name any entry); with a log, an
//                     "acceptRules" reason in design-check.json cites no id
//   [decision-stamp]  (INFO) a decision stamped in place, "(operator, <date>)", outside the log:
//                     give it an entry and cite the id there. Files the log lists under
//                     "## Records, not decisions" ("- `docs/ledger.md` — acceptance status")
//                     hold records, not decisions, and are not listed.
// Exit 0 = no finding (INFO lines may print), 1 = a finding, 2 = setup.
// sync/audit.mjs in CommonShared runs the same functions and also checks that a "Rule:" line
// names a shared rule that exists.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LOG = 'DECISIONS.md';
export const STATUSES = ['active', 'replaced', 'dropped'];
const ID = /\bD-\d{3,}\b/g;
const HEAD = /^##\s+(D-\d{3,})\s+(.+?)(?:\s+[—–-]\s+([a-z]+))?\s*$/;
const FIELD = /^[-*]\s+([A-Za-z ]+?):\s*(.*)$/;
// A decision recorded where it applies: "(operator, 2026-11-24)", "(operator, 22 Nov 2026)", and
// the forms projects also wrote: no comma ("operator 2026-11-10"), after a semicolon, "Sept", a
// capital ("Operator, …"), and "(user, <date>)". The narrow form missed hundreds of stamps in two
// projects (25 Nov 2026).
const STAMP = /\b(?:operator|user),?\s+(?:\d{4}-\d{2}-\d{2}|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? \d{4})/i;
const KEYS = { date: 'Date', by: 'By', rule: 'Rule', intent: 'Intent', decision: 'Decision', revisit: 'Revisit when', replaces: 'Replaces', replacedBy: 'Replaced by' };
const KEY_OF = Object.fromEntries(Object.entries(KEYS).map(([k, label]) => [label.toLowerCase(), k]));
// Files no citation lives in: dependencies, output, the binary kinds a repo carries.
const SKIP = /(^|\/)(node_modules|dist|build|vendor|coverage|release|\.git|\.venv|venv)\//;
const BINARY = /\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|gz|7z|woff2?|ttf|otf|mp[34]|webm|wav|exe|dll|so|dylib|bin|pptx?|docx?|xlsx?|sketch|lock)$/i;

/** The entries of a DECISIONS.md: { id, title, status, line, fields: { date, by, rule, ... } }. */
export function parseDecisions(text) {
  const entries = [];
  text.split(/\r?\n/).forEach((l, i) => {
    const h = l.match(HEAD);
    if (h) { entries.push({ id: h[1], title: h[2].trim(), status: h[3] ?? '', line: i + 1, fields: {} }); return; }
    if (/^#{1,2}\s/.test(l)) { entries.push(null); return; } // another section ends the entry
    const f = l.match(FIELD), cur = entries.at(-1);
    if (f && cur) cur.fields[KEY_OF[f[1].trim().toLowerCase()] ?? f[1].trim().toLowerCase()] = f[2].trim();
  });
  return entries.filter(Boolean);
}

/** What is wrong with each entry, as "line what". */
export function entryProblems(entries) {
  const seen = new Set(), ids = new Set(entries.map((e) => e.id));
  return entries.flatMap((e) => {
    const twice = seen.has(e.id);
    seen.add(e.id);
    return [...(twice ? ['the id is used twice; give this entry the next free one'] : []), ...fieldProblems(e), ...successorProblems(e, ids)]
      .map((what) => `${e.line} ${e.id}: ${what}`);
  });
}
/** The status and the fields every entry carries. */
function fieldProblems(e) {
  const out = [];
  if (!STATUSES.includes(e.status)) out.push(`end the heading with its status: — ${STATUSES.join(' | ')}`);
  if (!/^\d{4}-\d{2}-\d{2}\b/.test(e.fields.date ?? '')) out.push('add "- Date: YYYY-MM-DD"');
  if (!/^(operator|agent)\b/i.test(e.fields.by ?? '')) out.push('add "- By: operator" (or "agent" for a call the operator has not confirmed)');
  for (const k of ['intent', 'decision']) if (!e.fields[k]) out.push(`add "- ${KEYS[k]}: …"`);
  return out;
}
/** A replaced entry names the entry that replaced it, and that entry exists. */
function successorProblems(e, ids) {
  const next = e.fields.replacedBy?.match(/D-\d{3,}/)?.[0];
  if (e.status === 'replaced' && !next) return ['a replaced entry names its successor: "- Replaced by: D-…"'];
  return next && !ids.has(next) ? [`"Replaced by" names ${next}, which has no entry`] : [];
}

/** The shared rule an entry's "Rule:" line names, as { key, deviates, part }, or null ("none",
 *  absent). A rule line can bundle several rules ("lists scroll inside; table headers sticky;
 *  prose measure"), so "— deviates (table headers sticky)" names the part meant; part is '' when
 *  the line names none. Counting deviations per line merged different parts into one "3 projects"
 *  (a pull report, 25 Nov 2026). */
export function ruleOf(entry) {
  const m = (entry.fields.rule ?? '').match(/^`?([\w-]+:[\w-]+)`?(?:\s+[—–-]\s+(follows|deviates))?(?:\s*\(([^)]+)\))?/);
  return m ? { key: m[1], deviates: m[2] === 'deviates', part: (m[3] ?? '').trim() } : null;
}

// The block the shared sync writes into a project's agent doc: its "cite the id (`D-001`)" is an
// example, not a citation. Read as one, it failed every project with no D-001 (26 Nov 2026).
const MANAGED_BEGIN = /<!--\s*commonshared:begin\b/, MANAGED_END = /<!--\s*commonshared:end\b/;

/** Citations in one file that do not resolve: "line id what". CHANGELOG.md may name any entry;
 *  the shared managed block's examples are skipped. */
export function citeProblems(file, text, entries) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const history = /(^|\/)CHANGELOG\.md$/i.test(file);
  return outsideManaged(text).flatMap(([n, l]) => [...new Set(l.match(ID) ?? [])].map((id) => citeProblem(n, id, byId.get(id), history)).filter(Boolean));
}

/** [line number, text] of each line outside the shared managed block (its markers included). */
function outsideManaged(text) {
  let managed = false;
  return text.split(/\r?\n/).flatMap((l, i) => {
    if (MANAGED_BEGIN.test(l)) managed = true;
    const skip = managed;
    if (MANAGED_END.test(l)) managed = false;
    return skip ? [] : [[i + 1, l]];
  });
}

/** What is wrong with one citation of `id` on line `n`, or '' when it resolves. `e` is its entry;
 *  in a history file (CHANGELOG.md) any existing entry may be named. */
function citeProblem(n, id, e, history) {
  if (!e) return `${n} ${id} has no entry in ${LOG}`;
  if (history || e.status === 'active') return '';
  const successor = e.fields.replacedBy ? `: cite ${e.fields.replacedBy.match(/D-\d{3,}/)?.[0] ?? 'its successor'}` : '';
  return `${n} ${id} is ${e.status || 'without a status'}${successor}`;
}

/** "acceptRules" keys whose reason cites no entry id (only asked once the project keeps a log). */
export function uncitedAccepts(config) {
  return Object.entries(config?.acceptRules ?? {}).filter(([, why]) => !String(why ?? '').match(ID)).map(([k]) => k);
}

/** Lines that stamp a decision in place, "(operator, <date>)", with no entry id beside it. A stamp
 *  wrapped anywhere ("(operator," / "27 Oct" then "2026)" on the next line) counts on the line it
 *  starts on. */
export function stampLines(text) {
  const lines = text.split(/\r?\n/);
  return lines.flatMap((l, i) => {
    if (STAMP.test(l)) return l.match(ID) ? [] : [i + 1];
    const head = l.trimEnd(), joined = `${head} ${(lines[i + 1] ?? '').trim()}`;
    const m = joined.match(STAMP);
    return m && m.index < head.length && !joined.match(ID) ? [i + 1] : [];
  });
}

/** The project's text files: tracked and new unignored ones, else every file present. */
export function projectTextFiles(dir) {
  let files;
  try { files = execFileSync('git', ['-C', dir, 'ls-files', '-co', '--exclude-standard'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }).split('\n'); } catch { files = walk(dir); }
  return files.map((f) => f.trim().replace(/\\/g, '/')).filter((f) => f && !SKIP.test(f) && !BINARY.test(f) && existsSync(join(dir, f)));
}
function walk(dir, rel = '') {
  return readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) => {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (SKIP.test(`${r}/`)) return [];
    return e.isDirectory() ? walk(dir, r) : [r];
  });
}
const readText = (dir, f) => { try { const t = readFileSync(join(dir, f), 'utf8'); return t.includes('\0') ? '' : t; } catch { return ''; } };

/** Every finding for a project, as lines "[tag] file:line what" (INFO first for a note).
 *  knownRules (a Set of "<file>:<slug>" keys), when given, also checks each "Rule:" line. */
export function checkDecisions(dir, { files: given = projectTextFiles(dir), knownRules = null } = {}) {
  const files = given.filter((f) => !SKIP.test(f) && !BINARY.test(f));
  const hasLog = files.includes(LOG);
  const logText = hasLog ? readText(dir, LOG) : '';
  const entries = parseDecisions(logText);
  const records = recordPaths(logText);
  const out = [...entryProblems(entries).map((p) => `[decision-entry] ${LOG}:${p}`), ...unknownRules(entries, knownRules),
    ...records.filter((r) => !r.why).map((r) => `[decision-entry] ${LOG}:${r.line} "${r.path}": a record path says why its stamps are records ("- \`path\` — acceptance status by the operator's word")`)];
  for (const f of files.filter((x) => x !== LOG)) out.push(...fileFindings(f, readText(dir, f), entries, hasLog, isRecord(records, f)));
  return out;
}

/** The paths a log's "## Records, not decisions" section names: files (or folders, ending in "/")
 *  whose "(operator, <date>)" stamps record a status or history (an acceptance ledger, a build
 *  log), not a decision, so they are not listed as stamps to move. Each line reads
 *  "- `path` — why". A ledger of 105 acceptance stamps drowned a project's real stamp notes
 *  (25 Nov 2026). */
export function recordPaths(logText) {
  let inSection = false;
  return logText.split(/\r?\n/).flatMap((l, i) => {
    if (/^##\s/.test(l)) { inSection = /^##\s+Records, not decisions\s*$/i.test(l); return []; }
    const m = inSection && l.match(/^[-*]\s+`?([^`\s]+)`?\s*(?:[—–-]\s*(.*))?$/);
    return m ? [{ path: m[1].replace(/\\/g, '/'), why: (m[2] ?? '').trim(), line: i + 1 }] : [];
  });
}
const isRecord = (records, f) => records.some((r) => (r.path.endsWith('/') ? f.startsWith(r.path) : f === r.path));
/** Entries whose "Rule:" line names no shared rule (only when the caller knows the rules). */
function unknownRules(entries, knownRules) {
  if (!knownRules) return [];
  return entries.filter((e) => ruleOf(e) && !knownRules.has(ruleOf(e).key))
    .map((e) => `[decision-entry] ${LOG}:${e.line} ${e.id}: "Rule:" names ${ruleOf(e).key}, which is no shared rule (rule file id and line slug, as acceptRules keys are written, e.g. ui:control-heights-24-28-32-36px)`);
}
/** One file's citations, uncited acceptRules (with a log) and in-place stamps. */
function fileFindings(f, text, entries, hasLog, record = false) {
  if (!text) return [];
  const out = citeProblems(f, text, entries).map((p) => `[decision-cite] ${f}:${p}`);
  if (hasLog && /(^|\/)design-check\.json$/.test(f)) out.push(...acceptLines(f, text));
  if (!record && !/(^|\/)CHANGELOG\.md$/i.test(f)) out.push(...stampLines(text).map((n) => `INFO [decision-stamp] ${f}:${n} a decision stamped in place: give it a ${LOG} entry and cite its id here`));
  return out;
}
function acceptLines(file, text) {
  let cfg;
  try { cfg = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return []; } // BOM stripped; a broken file is the audit's setup error
  return uncitedAccepts(cfg).map((k) => `[decision-cite] ${file}: "acceptRules" "${k}" cites no ${LOG} entry: give the deviation an entry and use its id as the reason`);
}

/** The active entries, one line each: "D-001 title (rule, deviates)". */
export function listActive(entries) {
  return entries.filter((e) => e.status === 'active').map((e) => {
    const r = ruleOf(e);
    return `${e.id} ${e.title}${r ? ` (${r.key}${r.deviates ? ', deviates' : ''}${r.part ? `: ${r.part}` : ''})` : ''}`;
  });
}

function main(argv) {
  const dir = resolve(argv.find((a) => !a.startsWith('--')) ?? '.');
  if (!existsSync(dir)) { console.error(`[decisions] no such folder: ${dir}`); return 2; }
  if (argv.includes('--list')) {
    console.log(listActive(parseDecisions(readText(dir, LOG))).join('\n') || `(no active entries in ${LOG})`);
    return 0;
  }
  const found = checkDecisions(dir);
  if (found.length) console.log(found.join('\n'));
  const hard = found.filter((l) => !l.startsWith('INFO '));
  if (!hard.length) console.log(`OK: ${LOG} and its citations hold${found.length ? ` (${found.length} note(s))` : ''}.`);
  return hard.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
