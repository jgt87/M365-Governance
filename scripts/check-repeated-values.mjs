// The repeated-values ratchet (CommonShared docs/08 §5): a value or a block of code found in three or
// more files lives once, in a module the others import. Code written before the rule breaks it in
// places, so this is a ratchet, like check-code-size.mjs: a repeated value may not reach more files
// than the committed baseline beside this script allows, a file may not gain copied lines, and a new
// repeat fails. What counts is decided in repeatedValuesModel.mjs and repeatedValuesReader.mjs (copy
// all three files into scripts/).
// Origin: a canvas charting app's scripts/check-repeated-values.mjs (6 Dec 2026).
//
//   node scripts/check-repeated-values.mjs                 check (chain it into `npm run lint`)
//   node scripts/check-repeated-values.mjs --update        write the first baseline, or lower it
//                                                          after a move; it never rises by hand
//   node scripts/check-repeated-values.mjs --report <file> every repeat with its files, as JSON
//
// Needs `typescript` with its JS API (5.x or 6.x; TypeScript 7 has none) installed in the project:
// the type checker says which literals a literal type already holds. It reads JavaScript too. Counts
// the app code and scripts git lists, committed or not; tests keep their own values. A repeat that
// must stay (one value with two meanings that only share digits) is a question to the operator,
// never a raised number. Which constant a source reads is no machine's to judge: a review.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { copiedBlocks, createInterner, failures, isCountedFile, loweredBaseline, measure, repeatedValues } from './repeatedValuesModel.mjs';
import { codeTokens, valuesOf } from './repeatedValuesReader.mjs';

// Adjust per project, here only: a copy that differs from this template outside the CONFIG block is
// reported as stale by the audit, so a refresh stays a plain copy plus this block.
//   tsconfig       the project's TypeScript config, its references followed (null: none); a counted
//                  file no config takes in is read with plain options
//   exclude        files, or folders ending in "/", left out: copies of CommonShared's scripts, held
//                  by CommonShared's own tests
//   platformWords  more reviewed words of the platform the code uses (an API's event names), never a
//                  value of the project's own
//   classPrefixes  the project's own class prefixes (`app` for `app-panel`), so their class lists do
//                  not count
const CONFIG = {
  tsconfig: 'tsconfig.json',
  exclude: [
    'scripts/check-repeated-values.mjs', 'scripts/repeatedValuesModel.mjs', 'scripts/repeatedValuesReader.mjs',
    'scripts/check-code-size.mjs', 'scripts/code-size-reader.mjs', 'scripts/check-repowise-size.mjs',
    'scripts/repowiseSizeModel.mjs', 'scripts/release.mjs', 'scripts/check-eol.mjs', 'scripts/decisions.mjs', 'tools/design/',
    // the shared UI kit copies: changed in CommonShared only, which checks them
    'src/styles/kit/',
  ],
  platformWords: [],
  classPrefixes: [],
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = path.join('scripts', 'repeated-values-baseline.json');

/** The counted files git lists in `root`, committed or new (a new file counts before its commit). */
export function countedFiles(root, exclude = CONFIG.exclude) {
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0');
  return new Set(listed.filter((file) => file && isCountedFile(file, exclude) && fs.existsSync(path.join(root, file))));
}

/** The project's TypeScript, resolved from its root; it must have the JS API the reader uses. */
export async function loadTypeScript(root) {
  let resolved;
  try { resolved = createRequire(path.join(root, 'package.json')).resolve('typescript'); } catch {
    throw new Error('typescript is not installed in this project: add it as a devDependency (5.x or 6.x) and run npm install');
  }
  const loaded = await import(pathToFileURL(resolved).href);
  const ts = loaded.default ?? loaded;
  if (typeof ts.createProgram !== 'function') throw new Error(`typescript ${ts.version ?? '?'} has no JS API (TypeScript 7): install the 5.x or 6.x line for this check`);
  return ts;
}

/** The config files to read: `tsconfig` and every project it references, once each. */
function configFiles(ts, file, seen = new Set()) {
  if (!file || seen.has(file) || !fs.existsSync(file)) return [];
  seen.add(file);
  const fail = (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n')); };
  const config = ts.getParsedCommandLineOfConfigFile(file, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: fail });
  const refs = (config.projectReferences ?? []).map((ref) => ts.resolveProjectReferencePath(ref));
  return [{ fileNames: config.fileNames, options: config.options }, ...refs.flatMap((ref) => configFiles(ts, ref, seen))];
}

/** Plain options for the counted files no config takes in (scripts, another runtime's code). */
const plainOptions = (ts) => ({
  allowJs: true, allowImportingTsExtensions: true, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler, noEmit: true, skipLibCheck: true, strict: true, target: ts.ScriptTarget.ESNext,
});

/** Each counted file once, with the checker of the program that read it. */
export function readSources(ts, root, counted, tsconfig = CONFIG.tsconfig) {
  const sources = new Map();
  const relative = (file) => path.relative(root, file).split(path.sep).join('/');
  const take = (rootNames, options) => {
    const program = ts.createProgram({ rootNames, options: { ...options, noEmit: true } });
    const checker = program.getTypeChecker();
    for (const sourceFile of program.getSourceFiles()) {
      const file = relative(sourceFile.fileName);
      if (counted.has(file) && !sources.has(file)) sources.set(file, { sourceFile, checker });
    }
  };
  for (const config of configFiles(ts, tsconfig && path.join(root, tsconfig))) if (config.fileNames.length) take(config.fileNames, config.options);
  const rest = [...counted].filter((file) => !sources.has(file));
  if (rest.length) take(rest.map((file) => path.join(root, file)), plainOptions(ts));
  return sources;
}

/** The repeats of the tree: the repeated values, the copied blocks, their measure and the files read. */
export function measureTree(ts, root, config = CONFIG) {
  const counted = countedFiles(root, config.exclude);
  const sources = readSources(ts, root, counted, config.tsconfig);
  const valuesByFile = new Map();
  const tokenFiles = [];
  const intern = createInterner();
  const ctx = { ts, words: new Set(config.platformWords), classPrefixes: config.classPrefixes };
  for (const [file, { sourceFile, checker }] of [...sources].sort(([a], [b]) => (a < b ? -1 : 1))) {
    valuesByFile.set(file, valuesOf(sourceFile, { ...ctx, checker }));
    tokenFiles.push({ path: file, ...codeTokens(sourceFile, intern, ts) });
  }
  const values = repeatedValues(valuesByFile);
  const copies = copiedBlocks(tokenFiles);
  return { values, copies, current: measure(values, copies), read: sources.size, unread: [...counted].filter((file) => !sources.has(file)) };
}

const totals = (m) => `${Object.keys(m.values).length} values, ${Object.values(m.copiedLines).reduce((a, b) => a + b, 0)} copied lines`;

function writeReport(tree, target) {
  const report = {
    values: [...tree.values].map(([value, files]) => ({ value, count: files.length, files })).sort((a, b) => b.count - a.count),
    copies: [...tree.copies].map(([file, entry]) => ({ file, ...entry })).sort((a, b) => b.lines - a.lines),
  };
  fs.writeFileSync(target, `${JSON.stringify(report, null, 1)}\n`);
  console.log(`repeated values: ${totals(tree.current)} in ${tree.read} files; report written to ${target}`);
}

function writeBaseline(tree, file) {
  // The first run writes the measure; after that it only lowers.
  const next = fs.existsSync(file) ? loweredBaseline(tree.current, JSON.parse(fs.readFileSync(file, 'utf8'))) : tree.current;
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`repeated values baseline written: ${totals(next)}`);
}

/** The check: 0 when nothing grew, 1 when a value or a copied block reached more files. */
function check(tree, file) {
  if (!fs.existsSync(file)) {
    console.error(`repeated values: no baseline at ${BASELINE}; run with --update once to write it, and commit it`);
    return 1;
  }
  const baseline = JSON.parse(fs.readFileSync(file, 'utf8'));
  const found = failures(tree.current, baseline);
  if (found.length) {
    console.error('repeated values: a value or a block of code reached more files. Give it one home that the others import.');
    found.forEach((line) => console.error(`  ${line}`));
    console.error('`node scripts/check-repeated-values.mjs --report <file>` lists the files of each.');
    return 1;
  }
  const lower = failures(baseline, tree.current).length;
  console.log(`repeated values: nothing grew (${totals(baseline)} in the baseline${lower ? `; ${lower} entries can go lower: --update` : ''})`);
  return 0;
}

async function main(argv = process.argv.slice(2), root = ROOT) {
  const ts = await loadTypeScript(root);
  const tree = measureTree(ts, root);
  // An unread file would count as holding no value at all: an empty run is not a pass.
  if (tree.read === 0 || tree.unread.length) {
    console.error(`repeated values: ${tree.read} files read; ${tree.unread.length} counted files were not read: ${tree.unread.slice(0, 10).join(', ')}`);
    return 1;
  }
  const reportAt = argv.indexOf('--report');
  if (reportAt >= 0) writeReport(tree, path.resolve(argv[reportAt + 1] ?? 'repeated-values-report.json'));
  else if (argv.includes('--update')) writeBaseline(tree, path.join(root, BASELINE));
  else return check(tree, path.join(root, BASELINE));
  return 0;
}

// Runs only as a program: the tests import the parts above.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = await main(); } catch (error) {
    console.error(`repeated values: ${error.message}`);
    process.exitCode = 1;
  }
}
