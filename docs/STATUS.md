# Status — M365 Governance

Updated: 2026-12-10. Status values: `todo` / `done (code)` / `verified` / `unverified live`.

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | Scaffold builds and tests pass | verified | typecheck, lint, test, build, smoke pass |
| 2 | Project docs and v1 plan (`tasks/todo.md`) | done (code) | AGENTS, README, PRODUCT, DESIGN, DECISIONS D-001..D-006 |
| 3 | Server: guard, static allow-list, API, snapshot store | verified | server tests; smoke (403 without header, `..%2F` 404) |
| 4 | Sign-in (MSAL, DPAPI cache) | unverified live | code only; needs the app registration |
| 5 | Collectors: sites, links, labels, broad access | unverified live | parser tests on invented fixtures; no tenant run yet |
| 6 | Risk model and demo snapshot | verified | risk model tests, golden hashes over 3 seeds |
| 7 | Dashboard: 5 views, drawer, CSV export | verified (demo, dark) | browser check on port 5230 in demo mode; light theme and narrow widths not checked |
| 8 | Design checks and CommonShared audit | todo | `design-check.json` needs API stubs |
| 9 | Live run on the tenant | todo | operator: app registration, role, concealed names off |

Current blocker: the live run needs the operator's app registration (README → Configuration).
