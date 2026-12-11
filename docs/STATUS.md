# Status — M365 Governance

Updated: 2026-12-10. Status values: `todo` / `done (code)` / `verified` / `unverified live`.

| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | Scaffold builds and tests pass | verified | typecheck, lint, test, build, smoke pass |
| 2 | Project docs and v1 plan (`tasks/todo.md`) | done (code) | AGENTS, README, PRODUCT, DESIGN, DECISIONS D-001..D-006 |
| 3 | Server: guard, static allow-list, paged API, run store (SQLite), CSV export | verified | server tests; smoke (rows, export, 403 without header, `..%2F` 404) |
| 4 | Sign-in (MSAL, tokens in memory only, D-009) | unverified live | code only; needs the app registration |
| 5 | Collectors: sites, links, labels, broad access | unverified live | parser tests on invented fixtures; no tenant run yet |
| 6 | Risk model and demo tenant | verified | SharePoint rules tests, golden hashes over 3 seeds |
| 7 | Dashboard: 5 views, pager, drawer, CSV export, Scan sites | verified (demo, dark) | browser check, demo with 2,000 sites: every view 1,632 px wide at 1920×1080, 1,248 px at 1536×864, no page or sideways scroll; light theme, phone widths and the Scan sites panel not checked in a browser |
| 7a | Large tenants: two layers, carry-over, resume, throttle, site limit (D-007) | done (code) | runDb, throttle, collect and app tests; 120,000-site demo store probe; no tenant run yet |
| 7c | Data folder encrypted with EFS (D-010) | verified (this machine) | dataProtection tests; live probe: folder, earlier file and new run file encrypted in 1.1 s; check script "Folder encryption (EFS): OK" |
| 7b | Read-only rule test | verified | `tests/readOnly.test.ts`; fails on a planted `fetch` POST and a `ReadWrite` scope |
| 7d | Modules: registry, folders, run store and API per module, scopes per module (D-011) | done (code) | golden hashes over 3 seeds unchanged; collect, registry, runDb, app and read-only tests; smoke |
| 7f | One row per site in grouped views (D-014) | done | `npm test` (groups in runDb and API tests), smoke checks the groups route |
| 7e | Install and update from public releases (D-013) | released v0.1.0 | `npm run test:ps` 21 Pester tests; bundled server checked by smoke; the release script checked the published package; installer not yet run from the release on a target machine |
| 7g | "Scanned" column in Sites, "(earlier run)" mark for kept results | done (code) | runDb test; rows of open runs rebuilt once (ROWS_VERSION) |
| 7h | Licenses module: products, licensed users, last use, last sign-in (D-015) | done (code) | licenses rules and collector tests (fake Graph: 403 without P1, report mapping); demo run and smoke; permissions checked on Microsoft Learn; no tenant run |
| 7i | Product names from Microsoft's product list (MIT), `npm run skus` | done (code) | parser tests; 620 products copied on 11 Dec 2026 (list dated 19 Aug 2026) |
| 7k | Settings: Mode (System, Light, Dark) and Theme (Blue default, Grey); site report light and blue | done (code) | appearance and palette tests; checked in the demo: both choices kept, System and Blue clear them; report rendered light with a dark system setting |
| 7l | Settings switches on the title row, sliding; report counts per level with their noun; app icon; README screenshots; site names no longer break inside a word | done (code) | report count test; kit Segmented resize test; checked in the demo in light and dark |
| 7m | v0.2.0 released | done | release gates: typecheck, lint, test, build, smoke; zip and SHA256SUMS on GitHub |
| 7n | Compare runs: Changes view (New, Closed, Not checked) and "first seen" (D-019) | released v0.3.0 | compare tests on two demo runs; checked in the demo; not run on two live runs |
| 7o | Node 24 or newer; installer and updater try Node 26 for the user (D-018) | released v0.3.0 | Pester tests; smoke on Node 24.20.0; the real download put Node 26.15.0 in a test home folder (41 s) and smoke passed on it; CI on Node 24 and 26 |
| 7p | Site label against the most sensitive file label (D-020) | done (code) | rule and collector tests; demo shows 12 "below" and 1 "above"; not run on a live tenant |
| 7zg | One current view (D-025): a run starts from the run before, "Scan due" keeps old findings, run picker removed | done (code), not committed | collect, listing, coverage and golden tests (hash changed by the wording only, proven); not tried on a live tenant |
| 7zh | Exposure score per site and for the tenant, Copilot risk; a site not read in full gets no score and says why (operator 6a, 7a, 8a) | done (code), not committed | exposure.test.ts, viewSummary.test.ts, golden hashes unchanged; not tried on a live tenant |
| 7zi | Action list (CSV) and PowerShell fix script from selected findings (D-016) | done (code), not committed | fixes, fixScript (hostile quoting, -WhatIf, tenant check, allow-list, never run by the server), selection tests; PnP parameters not checked on a tenant |
| 7zo | Stop a run: Stop button, POST /api/collect/stop (app header), modules and the PowerShell site step take no new item (operator 4a) | done (code), not committed | collect, psSites and route tests; a run stopped in layer 1 continues with layer 2 only |
| 7zn | PowerShell reads (D-012, D-026): session with allow-list, Settings tab, Get-SPOTenant, Get-SPOSite per site, Get-EXOMailbox, machine check | done (code), not committed | allow-list and hostile-value tests, readOnly verb rule, fake-process session tests, golden hashes unchanged, test:ps; not tried with real PowerShell or on a tenant |
| 7zm | Storage view for SharePoint: storage, inactive sites, cost estimate from a price per GB set in Settings | done (code), not committed | storage and price field tests, price route needs the app header, golden hashes unchanged; archived sites not shown; not tried on a live tenant |
| 7zk | Groups and Teams module (off by default): owners, members, guests, visibility, team, last activity | done (code), not committed | rules and collector tests with Graph fakes, demo, run totals; not tried on a live tenant |
| 7zl | Tenant settings module (off by default): SharePoint tenant settings against a baseline | done (code), not committed | rules and collector tests (200, 403 shown as not readable); 7 of 14 settings need PowerShell (D-012); not tried on a live tenant |
| 7zj | Guests module (off by default): guests, invite state, last sign-in, groups (operator 4a, 5a) | done (code), not committed | rules, collector with Graph fakes, demo, readOnly scopes; not tried on a live tenant |
| 7zf | Checks: `check:a11y` scans only the screens the changes reach and skips a build that passed; `check:a11y:full` is a release gate; element contracts on 12 of the 25 screens; lint runs `check-eol` and `decisions.mjs` | done (code), not committed | scope test; `check:a11y:full` 2026-12-11 passes: 54 screens (27 at 1440 and 390 px, light and dark), no WCAG fault, element contracts held; kit Switch, Segmented and the sort-arrow contract fixed in CommonShared (not committed there) and synced; accepted: badge-fill (D-004), table-rows (operator 2a), switch-aria (Modules switches save on the server) |
| 7ze | Failed requests in the run banner (per status and place, cause and fix); `npm run probe:sites` for a second site list source | done (code), not released | client, place, store, wording, API and probe tests; demo shows 3 kinds; WCAG scan 50 screens; probe not run on a live tenant (operator step); second source not built until the probe answers |
| 7zd | Settings, Modules: a switch per module, written to the settings file (demo: in memory); side menu shows only modules that are on | released v0.3.11 | API, settings file and menu tests; demo: Licenses off hides its section and its address opens Findings; WCAG scan 48 screens; not tried on a live tenant (new sign-in for added permissions) |
| 7zc | Version at the bottom left of Settings; `npm run check:a11y` scans every screen with demo data | released v0.3.10 | 46 screens in light and dark at 1440 and 390 px: no WCAG A/AA violation; also fails on a low contrast axe leaves as "needs review" (proven: the old white-on-white Scan sites panel put back failed it); screenshots of item panel, Scan sites and Settings |
| 7zb | A token that cannot be had (public app, SharePoint) is not retried: no request, no backoff, no console line per try | released v0.3.9 | client test with a refusing token; not tried on a live tenant |
| 7za | Site list file: a download address that keeps failing (502) gets a new one from Graph, up to 3 addresses, before the paged read | released v0.3.8 | Graph fakes (new address, 3 addresses, no new address on 4xx); not tried on a live tenant |
| 7z | Site list read as one report file (paged form as fallback); console log of steps and failed requests; empty tables of unfinished runs say "not read"; Scan sites gives the real reason it waits | released v0.3.7 | Graph fakes, CSV header names from Microsoft's docs, design checks; not tried on a live tenant |
| 7y | Reports read again from page one after a refused page (503 continuation); Scan sites panel title and Close readable | released v0.3.6 | Graph fakes, browser colour check, design checks; not tried on a live tenant |
| 7x | Sign-in cancel and 5-minute limit; readable account name; job line above the page; user list survives a Graph 500; private-term check | released v0.3.5 | offline MSAL test, Graph fakes, design checks; not tried on a live tenant |
| 7w | Update replaces every file (same size and date skipped by robocopy: blank page after an update) | released v0.3.4 | Pester, also 8.3 short paths; not yet run on the target machine |
| 7v | Licenses: account end date ("Leaves on", source, 3 findings; D-024) | released v0.3.4 | collector, rules, rows tests; not read on a live tenant |
| 7u | Sign-in always shows the account picker, for a separate administrator account | released v0.3.3 | sign-in source test; not seen on a live sign-in |
| 7t | First start without setup: Microsoft's public app; Settings window with App registration tab (D-023); install start file without a final line break | released v0.3.2 | config, settings file, registration list, route and geometry tests; Pester 35; design checks on both Settings tabs (60 rendered, 17 interaction, no WCAG A/AA violation); drag, resize, tabs and Esc checked in the demo; not signed in on a live tenant: whether the public app gets a SharePoint token is not known |
| 7s | Files that cannot take a label: count per type, newest files listed, in the site panel and the site report (D-022) | done (code) | collector tests (refiner, paging, failures), section and report tests; checked in the demo (panel and report); not run on a live tenant |
| 7r | File labels counted over labelable file types; "Cannot take a label" column (D-021) | committed 4f14a7f | collector tests (queries, counts, failed total); golden hashes unchanged; not run on a live tenant |
| 7q | Shortcut icon; each start puts the Start menu shortcut back | done (code) | Pester test of the shortcut; icon in the package; not run through a real install |
| 7j | Site report: one HTML file per site for its owner (operator "1a") | done (code) | report tests (hostile values escaped, no script or load); demo download checked and rendered in Edge; not yet uploaded to a real Site Pages library |
| 8 | Design checks and CommonShared audit | todo | `design-check.json` needs API stubs |
| 9 | Live run on the tenant | todo | operator: app registration, role, concealed names off |

Current blocker: the live run needs the operator's app registration (README → Configuration).
