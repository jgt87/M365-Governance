// Which screens of `npm run check:a11y` depend on the changed files. Pure; check-a11y-all.mjs runs
// it, and scans only those screens. `npm run check:a11y:full` and the release scan every screen.
// Why: the full scan takes about 5 minutes, and most changes touch one part of the app (operator,
// 2026-12-11). A rule here can be wrong: a file can break a screen it does not name. So a file it
// does not know scans every screen, and the release always runs the full scan.
//
// A screen is named as check-a11y-all.mjs names it: "<view id>", "<view id>: item panel",
// "<view id>: group opened", "settings: <tab>", "banner: failed requests", "scan sites".

/** Files that change no screen: tests, the server's code, docs, tooling outside this scan. */
const NO_SCREEN = [/\.test\.[cm]?[jt]sx?$/, /^server\//, /^docs\//, /^tasks\//, /^tests\//, /^validation\//, /^tools\/(?!design\/)/, /^\.github\//, /^[^/]+\.md$/, /^scripts\/(?!check-a11y-all|a11yScope)/];

/** The screens a file reaches; ALL when they cannot be told. First match wins. */
const RULES = [
  [/^(src|shared)\/modules\/([a-z0-9]+)\//, (m, s) => s.module === m[2]],
  [/^src\/components\/settings\/|^src\/components\/Settings\.tsx$|^src\/lib\/modulesSetting\.ts$/, (_, s) => s.name.startsWith("settings:")],
  [/^src\/components\/(RequestFailures|CoverageNotice)\.tsx$|^src\/lib\/(requestWording|coverageText)\.ts$/, (_, s) => s.name === "banner: failed requests" || s.home],
  [/^src\/components\/(RunControls|ScanSites[A-Za-z]*)\.tsx$/, (_, s) => s.name === "scan sites" || s.home],
  [/^src\/components\/ItemPanel[A-Za-z]*\.tsx$/, (_, s) => s.name.endsWith(": item panel")],
  [/^src\/components\/GroupTable[A-Za-z]*\.tsx$/, (_, s) => s.name.endsWith(": group opened")],
];

export const ALL = "all";

/**
 * The screens to scan for these changed files (paths from the repo root, with "/"): ALL, or the
 * names of the screens. `screens`: { name, module (null for a view of every module), home }.
 */
export function screensFor(files, screens) {
  const out = new Set();
  for (const f of files) {
    if (NO_SCREEN.some((re) => re.test(f))) continue;
    const rule = RULES.map(([re, keep]) => [re.exec(f), keep]).find(([m]) => m);
    if (!rule) return ALL;
    for (const s of screens) if (rule[1](rule[0], s)) out.add(s.name);
  }
  return [...out];
}
