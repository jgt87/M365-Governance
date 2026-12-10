// The repeated-values ratchet's decisions (CommonShared docs/08 §5): which files count, which
// strings are words of the platform, which code is copied into three or more files, the ratchet
// against the baseline, and the label homes check. Pure and dependency-free: the syntax-tree reading
// is repeatedValuesReader.mjs, the program and the files are check-repeated-values.mjs.
// Origin: a canvas charting app's scripts/repeatedValuesModel.mjs (6 Dec 2026).
//
// The rule (operator, 6 Dec 2026): "If we have something that is repeated across many files, then it
// should be an imported helper script." And for words (7 Dec 2026): "Words can be reused, as long as
// they have exclusive coding constants and functions." So a value or a block of code in three or more
// files lives once, and a label lives in the home of its own feature: one constant per meaning.
//
// project-rules: pure-module: a copy is tested where it comes from, by CommonShared's
// templates/scripts/test/repeatedValuesModel.test.mjs; a project copies it unchanged.

/** "Many files": a value or a copied block in this many files or more. */
export const MIN_FILES = 3;
/** The shortest copied block that counts, in tokens and in lines (a common copy finder's defaults). */
export const MIN_BLOCK_TOKENS = 50;
export const MIN_BLOCK_LINES = 5;
/** Shorter strings are words of the platform or a unit far more often than a value of the project's. */
export const MIN_STRING_LENGTH = 4;
/** Smaller numbers are counts, steps and offsets; from here on a number is usually a value with a meaning. */
export const MIN_NUMBER = 100;

/** App code and scripts count; tests, test helpers, fixtures and build output keep their own values
 *  (a test that imports the value it checks proves nothing). `.check.` is a copy-in test's name. */
const CODE_FILE = /\.(?:tsx?|mts|cts|mjs|cjs|jsx?)$/;
const NOT_COUNTED = /\.d\.[cm]?ts$|\.(?:test|spec|check)\.|(?:^|\/)(?:tests?|__tests__|testing|fixtures?|e2e|node_modules|dist|build|vendor|coverage|temp|\.worktrees)\//;

/** Whether a project-relative path is counted. `exclude` holds files, and folders ending in "/". */
export function isCountedFile(file, exclude = []) {
  const left = exclude.some((x) => (x.endsWith('/') ? file.startsWith(x) : file === x));
  return CODE_FILE.test(file) && !NOT_COUNTED.test(file) && !left;
}

/** Words the language, the DOM, ARIA, CSS, HTTP and Node define; reviewed, never a value of the project's. */
export const PLATFORM_WORDS = new Set([
  // typeof results and encodings
  'bigint', 'boolean', 'function', 'number', 'object', 'string', 'symbol', 'undefined', 'utf8', 'utf-8', 'base64', 'binary',
  // keys
  'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'Backspace', 'Delete', 'Enter', 'Escape', 'Home', 'PageDown', 'PageUp',
  'Shift', 'Control', 'Meta',
  // events
  'blur', 'change', 'click', 'contextmenu', 'focus', 'focusin', 'focusout', 'input', 'keydown', 'keyup', 'load', 'message',
  'mousedown', 'mousemove', 'mouseup', 'pointercancel', 'pointerdown', 'pointerleave', 'pointermove', 'pointerup', 'resize',
  'scroll', 'storage', 'touchend', 'touchmove', 'touchstart', 'visibilitychange', 'wheel', 'error', 'close', 'open',
  // ARIA roles and values
  'alert', 'button', 'checkbox', 'dialog', 'group', 'listbox', 'menu', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'option', 'polite', 'assertive', 'presentation', 'radio', 'radiogroup', 'region', 'separator', 'slider', 'status',
  'switch', 'tablist', 'tabpanel', 'toolbar', 'tooltip', 'true', 'false', 'mixed',
  // CSS keywords
  'absolute', 'auto', 'block', 'bottom', 'center', 'currentColor', 'default', 'fixed', 'flex', 'hidden', 'inherit', 'inline',
  'middle', 'none', 'normal', 'pointer', 'relative', 'round', 'smooth', 'solid', 'transparent', 'visible',
  'horizontal', 'vertical', 'left', 'right', 'nowrap',
  // HTML and forms
  'decimal', 'numeric', 'submit', 'text', 'email', 'password', 'loading', 'select', 'noopener noreferrer', '_blank',
  // HTTP, Web Crypto and media types
  'GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS', 'Content-Type', 'Authorization', 'origin', 'SHA-256', 'HMAC',
  'application/json', 'application/gzip', 'text/plain', 'text/html', 'text/csv', 'image/png', 'no-store',
  // URL schemes, as `URL.protocol` reads them
  'http:', 'https:',
  // pointer types, canvas and HTML names
  'mouse', 'touch', 'bold', 'italic', 'span',
  // pure black and white: the ends of every palette, not a choice that drifts
  '#000000', '#ffffff', '#000', '#fff',
]);

/** A word of the platform: the reviewed list, or one the project's CONFIG adds (`extra`, a Set). */
export const isPlatformWord = (text, extra = new Set()) => PLATFORM_WORDS.has(text) || extra.has(text);

/** Numbers the platform defines: percent, milli, a kibibyte, degrees, a byte and the HTTP statuses. */
export const PLATFORM_NUMBERS = new Set([100, 1000, 1024, 360, 255, 256, 200, 201, 204, 301, 302, 304, 400, 401, 403,
  404, 405, 409, 413, 415, 422, 429, 500, 502, 503, 504]);

/** JSX attributes whose values are words of HTML or ARIA (a label or title is copy, and counts). */
export const PLATFORM_ATTRIBUTES = new Set(['role', 'type', 'inputMode', 'autoComplete', 'enterKeyHint', 'rel', 'target',
  'dir', 'lang', 'method', 'encType', 'scope', 'autoCapitalize', 'viewBox', 'xmlns', 'strokeLinecap', 'strokeLinejoin',
  'fillRule', 'clipRule']);

/** Calls whose string arguments are class lists. */
export const CLASS_CALL = /^(?:cn|clsx|classNames|twMerge|cx)$/;
/** One word of a class list: lower case, no space (`text-muted`, `md:h-full`, `bg-[var(--accent)]`). */
const CLASS_WORD = /^[!a-z0-9:\-[\]().%#/_,&>~=+*@'"]+$/;
/** A word only a class list holds: a utility with its value, or a bare utility. */
const UTILITY = new RegExp(String.raw`^!?(?:[a-z0-9-]+:)*-?(?:(?:text|bg|border|rounded|p[xytrbl]?|m[xytrbl]?|w|h|size|min|max|gap|items|justify|font|shadow|ring|z|opacity|transition|cursor|overflow|select|pointer|leading|tracking|space|top|left|right|bottom|inset|outline|self|place|duration|ease|whitespace|fill|stroke|grid|flex|inline|col|row|basis|order|translate|scale|rotate|origin|animate|aspect|object|backdrop|blur|divide|from|to|via|decoration|align|break|content|line|touch|scroll|snap|accent|caret|will)-`
  + String.raw`|(?:flex|grid|block|inline|hidden|absolute|relative|fixed|sticky|truncate|underline|uppercase|lowercase|italic|shrink|grow|outline|border|rounded|shadow|ring|transition|tabular-nums|sr-only|contents|isolate|invisible)$)`);

/** A class of the project's own, by its prefix (`app-panel` for the prefix `app`), variants allowed. */
const ownClass = (word, prefixes) => prefixes.some((p) => word.replace(/^!?(?:[a-z0-9-]+:)*/, '').startsWith(`${p}-`));

/** A string that is a class list: every word could be a class, and one is a utility or the project's own. */
export function isClassList(text, ownPrefixes = []) {
  const words = text.trim().split(/\s+/);
  return words.every((word) => CLASS_WORD.test(word)) && words.some((word) => UTILITY.test(word) || ownClass(word, ownPrefixes));
}

/** value -> the sorted files that hold it, for the values in at least `minFiles` files. */
export function repeatedValues(valuesByFile, minFiles = MIN_FILES) {
  const filesByValue = new Map();
  for (const [file, values] of valuesByFile) {
    for (const value of values) {
      if (!filesByValue.has(value)) filesByValue.set(value, []);
      filesByValue.get(value).push(file);
    }
  }
  return new Map([...filesByValue].filter(([, files]) => files.length >= minFiles)
    .map(([value, files]) => [value, files.sort()]));
}

/** A token text -> a small number, shared by every file of one run. */
export function createInterner() {
  const numbers = new Map();
  return (text) => {
    if (!numbers.has(text)) numbers.set(text, numbers.size + 1);
    return numbers.get(text);
  };
}

// Fingerprints of GRAM tokens, winnowed so that any shared run of MIN_BLOCK_TOKENS keeps one
// (the winnowing of Schleimer, Wilkerson and Aiken): no copy finder to install.
const GRAM = 20;
const WINDOW = MIN_BLOCK_TOKENS - GRAM + 1;
const BASE = 1000003;

function gramHashes(ids) {
  const count = ids.length - GRAM + 1;
  if (count <= 0) return new Uint32Array(0);
  const hashes = new Uint32Array(count);
  let top = 1;
  for (let i = 1; i < GRAM; i += 1) top = Math.imul(top, BASE);
  let hash = 0;
  for (let i = 0; i < GRAM; i += 1) hash = (Math.imul(hash, BASE) + ids[i]) | 0;
  hashes[0] = hash >>> 0;
  for (let i = 1; i < count; i += 1) {
    hash = (Math.imul(hash - Math.imul(ids[i - 1], top), BASE) + ids[i + GRAM - 1]) | 0;
    hashes[i] = hash >>> 0;
  }
  return hashes;
}

/** The rightmost smallest hash between start and end. */
function smallestIn(hashes, start, end) {
  let best = start;
  for (let i = start + 1; i < end; i += 1) if (hashes[i] <= hashes[best]) best = i;
  return best;
}

/** The positions of the winnowed fingerprints: the rightmost smallest hash of each window. */
export function fingerprints(ids) {
  const hashes = gramHashes(ids);
  if (hashes.length === 0) return [];
  const picked = [];
  for (let start = 0; start <= Math.max(hashes.length - WINDOW, 0); start += 1) {
    const best = smallestIn(hashes, start, Math.min(start + WINDOW, hashes.length));
    if (picked[picked.length - 1]?.position !== best) picked.push({ hash: hashes[best], position: best });
  }
  return picked;
}

/** The longest equal run through a and b (positions of one shared gram), as [startA, endA, startB]. */
function extendMatch(a, b, pa, pb) {
  let back = 0;
  while (pa - back > 0 && pb - back > 0 && a[pa - back - 1] === b[pb - back - 1]) back += 1;
  let ahead = 0;
  while (pa + ahead < a.length && pb + ahead < b.length && a[pa + ahead] === b[pb + ahead]) ahead += 1;
  return ahead >= GRAM ? [pa - back, pa + ahead, pb - back] : null;
}

/** Buckets this full are boilerplate a hundred files share; their runs show up through rarer grams too. */
const MAX_BUCKET = 200;

function fingerprintIndex(files) {
  const index = new Map();
  files.forEach((file, fileIndex) => {
    for (const { hash, position } of fingerprints(file.ids)) {
      if (!index.has(hash)) index.set(hash, []);
      index.get(hash).push([fileIndex, position]);
    }
  });
  return index;
}

/** Records one match of a against b (and b against a) unless a match already covers it. */
function recordMatch(matches, files, [fa, pa], [fb, pb]) {
  const key = `${fa}:${fb}`;
  const known = matches.get(key) ?? [];
  if (known.some(([start, end, startB]) => pa >= start && pa < end && pb - pa === startB - start)) return;
  const match = extendMatch(files[fa].ids, files[fb].ids, pa, pb);
  if (match) matches.set(key, [...known, match]);
}

/** Every maximal run of equal tokens between two different files, keyed "fileA:fileB" (A before B). */
export function sharedRuns(files) {
  const matches = new Map();
  for (const bucket of fingerprintIndex(files).values()) {
    if (bucket.length < 2 || bucket.length > MAX_BUCKET) continue;
    for (let i = 0; i < bucket.length; i += 1) {
      for (let j = i + 1; j < bucket.length; j += 1) {
        const [first, second] = bucket[i][0] < bucket[j][0] ? [bucket[i], bucket[j]] : [bucket[j], bucket[i]];
        if (first[0] !== second[0]) recordMatch(matches, files, first, second);
      }
    }
  }
  return matches;
}

const lineSpan = (lines, start, end) => lines[end - 1] - lines[start] + 1;
const isBlock = (file, start, end) => end - start >= MIN_BLOCK_TOKENS && lineSpan(file.lines, start, end) >= MIN_BLOCK_LINES;

/** file index -> other file index -> the token ranges of the file that the other file also holds. */
function coverage(files, runs) {
  const cover = files.map(() => new Map());
  const add = (file, other, range) => {
    if (!cover[file].has(other)) cover[file].set(other, []);
    cover[file].get(other).push(range);
  };
  for (const [key, list] of runs) {
    const [fa, fb] = key.split(':').map(Number);
    for (const [start, end, startB] of list) {
      if (!isBlock(files[fa], start, end)) continue;
      add(fa, fb, [start, end]);
      add(fb, fa, [startB, startB + end - start]);
    }
  }
  return cover;
}

/** How many other files hold each token of a file, each other file counted once. */
function holders(length, byOther) {
  const counts = new Int32Array(length);
  for (const ranges of byOther.values()) {
    const marked = new Uint8Array(length);
    for (const [start, end] of ranges) marked.fill(1, start, end);
    for (let i = 0; i < length; i += 1) counts[i] += marked[i];
  }
  return counts;
}

/** The runs of a file held by at least `others` other files, as blocks. */
function blocksOf(file, counts, others) {
  const blocks = [];
  for (let i = 0; i < counts.length;) {
    if (counts[i] < others) { i += 1; continue; }
    let end = i;
    while (end < counts.length && counts[end] >= others) end += 1;
    if (isBlock(file, i, end)) blocks.push({ start: i, end, firstLine: file.lines[i], lastLine: file.lines[end - 1] });
    i = end;
  }
  return blocks;
}

/**
 * The code copied into at least `minFiles` files: per file, its copied blocks (line ranges) and the
 * number of lines in them, the measure the baseline holds. Copies inside one file do not count: the
 * rule is about files. `files` are { path, ids, lines } (repeatedValuesReader.codeTokens).
 */
export function copiedBlocks(files, minFiles = MIN_FILES) {
  const cover = coverage(files, sharedRuns(files));
  const result = new Map();
  files.forEach((file, index) => {
    const blocks = blocksOf(file, holders(file.ids.length, cover[index]), minFiles - 1);
    if (blocks.length === 0) return;
    const lines = new Set();
    for (const { start, end } of blocks) for (let i = start; i < end; i += 1) lines.add(file.lines[i]);
    const others = new Set();
    for (const [other, ranges] of cover[index]) {
      if (ranges.some(([start, end]) => blocks.some((block) => start < block.end && end > block.start))) others.add(files[other].path);
    }
    result.set(file.path, { lines: lines.size, blocks, others: [...others].sort() });
  });
  return result;
}

/** What the baseline holds: each repeated value's file count, each file's copied lines. */
export function measure(values, copies) {
  return {
    values: Object.fromEntries([...values].sort(([a], [b]) => (a < b ? -1 : 1)).map(([value, files]) => [value, files.length])),
    copiedLines: Object.fromEntries([...copies].sort(([a], [b]) => (a < b ? -1 : 1)).map(([file, { lines }]) => [file, lines])),
  };
}

/** The entries of a measure above what the baseline allows, worded by `say`. */
const above = (measured, allowed = {}, say) => Object.entries(measured)
  .filter(([key, count]) => count > (allowed[key] ?? 0))
  .map(([key, count]) => say(key, count, allowed[key] ?? 0));

/** The ways the measure goes past the baseline: a value in more files, a file with more copied lines. */
export function failures(current, baseline) {
  return [
    ...above(current.values, baseline.values, (value, count, allowed) => `value ${value} is in ${count} files (allowed ${allowed})`),
    ...above(current.copiedLines, baseline.copiedLines, (file, lines, allowed) => `${file} has ${lines} copied lines (allowed ${allowed})`),
  ];
}

/** The baseline after a move: each entry at the lower of the two, an entry that went away gone, nothing new. */
export function loweredBaseline(current, baseline) {
  const lower = (now, before) => Object.fromEntries(Object.entries(before)
    .filter(([key]) => key in now)
    .map(([key, allowed]) => [key, Math.min(allowed, now[key])]));
  return { values: lower(current.values, baseline.values ?? {}), copiedLines: lower(current.copiedLines, baseline.copiedLines ?? {}) };
}

/**
 * Labels that one label home holds under more than one key. A home is one feature's module of the
 * words it shows, keyed by what each names ({ HOME: { key: label } }, or a named constant as a home
 * of its own). A word may name two things when each meaning has its own constant in the home of its
 * own feature, and its own functions (operator, 7 Dec 2026), so the same word in two homes passes;
 * two keys of one home with one value are one meaning with two constants, or a second meaning
 * without a home of its own, and fail. Which key a source reads stays a review: no check can tell
 * two meanings of one word apart. Each entry: the label and its references in that one home.
 */
export function repeatedLabels(homes) {
  return Object.entries(homes).flatMap(([home, table]) => {
    const references = new Map();
    for (const [key, label] of Object.entries(table)) references.set(label, [...(references.get(label) ?? []), `${home}.${key}`]);
    return [...references].filter(([, refs]) => refs.length > 1).map(([label, refs]) => ({ label, references: refs }));
  });
}
