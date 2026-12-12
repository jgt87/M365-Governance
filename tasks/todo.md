# Plan — M365 Governance v1

Goal: one local tool that shows, for one Microsoft 365 tenant, which SharePoint sites exist,
who can reach them, how they are shared and how their files are labelled, with a risk level
per finding. Read-only toward the tenant (core: stay read-only first).

Settled by the operator: D-001 stack, D-002 sign-in, D-003 v1 scope, D-004 palette.

Plan agreed by the operator 2026-12-10. Coverage: D-005. Read-only: D-006.

## Prerequisite (operator, in the tenant)
- [ ] Register one public-client app in Entra ID with the delegated permissions in README →
  Configuration and grant admin consent. The tool never changes tenant settings.
- [ ] The signing-in account has the SharePoint Administrator or Reports Reader role
  (Global Reader gets no detailed report data).
- [ ] Report setting "conceal user, group and site names" is off, or site URLs show as hashes.

## Steps
1. [x] Check every Graph call and its delegated permission against Microsoft Learn; record the
   list in README → Configuration. No call that writes (D-006).
2. [x] Server skeleton: `server/` (Node, run as `node --import tsx`), bound to 127.0.0.1 on a
   fixed port, allow-list static route for `dist/`, Origin/Host check + `X-M365Gov: 1` on POST,
   zod validation on every route. Tests: look-alike origins, `..%2F` 404.
3. [x] Sign-in: MSAL Node, interactive sign-in in the system browser; token cache sealed with
   DPAPI; no write scopes requested, and the Graph client has GET only (no switch needed).
4. [x] Collectors, each a module with injected `fetch` and tests on fictional fixtures:
   - site inventory (all sites, owners, last activity, storage, site label, Teams link)
   - sharing links (anyone / organisation / specific people, expiry)
   - file labels (labelled vs unlabelled per site, counted by search; background job with
     progress; a run that stops is started again, not resumed)
   - broad groups ("Everyone", "Everyone except external users", groups above a size limit)
   Retry only GET calls on 429/5xx with backoff and capped `Retry-After`.
5. [x] Snapshot store: one folder per run under gitignored `/data/snapshots/`, atomic writes,
   schema version in each file. Old snapshots are never overwritten.
6. [x] Risk model: pure `riskModel.ts`, a table keyed by finding kind → high / medium / low,
   with the reason text. Tests for each kind.
7. [x] Dashboard (React): Findings, Sites, Sharing links, File labels, Broad access, site
   detail drawer; empty, loading and error states; CSV export (formula-safe). Shared kit parts:
   AppShell, Tabs, SearchBox, MultiSelect, Drawer, Loading, Toast, Tooltip, Icon (no Chart in v1).
8. [x] Demo mode: `npm run demo` serves a fictional tenant (`.example` domains) so the UI works
   without sign-in. Fixtures are invented; no live values.
9. [ ] Checks: typecheck, lint, test, build, smoke, design checks; CommonShared audit clean.
   Done: typecheck, lint, test, build, smoke. Open: design checks (need API stubs in
   `design-check.json`), CommonShared audit, light theme and narrow widths in the browser.
10. [ ] Live run on the tenant (operator signs in); results go only to `/data/`.

## Large tenants (120,000 sites, millions of files; agreed 2026-12-10, D-007)
1. [x] Store each run in SQLite (`node:sqlite`, built into Node 26) with indexes, not one JSON file.
2. [x] Paged API: filter, sort and counts on the server; the UI loads one page of rows at a time.
3. [x] Resumable run: a checkpoint per site, so a stopped run continues where it stopped.
4. [x] Throttling: one shared back-off for all workers on 429/503, `Retry-After`, a
   User-Agent that names the tool; concurrency adapts to the answers.
5. [x] Two layers: the usage report scores every site in minutes; the detail scan takes the
   sites with the highest report risk first, within a limit per run.
6. [x] Incremental runs: scan again only sites with activity since the last run.
7. [x] Coverage at this size: delegated with two layers (D-007).
8. [x] On-demand scan: "Scan sites" panel (paste addresses or import a CSV, at most 5,000) and
   "Scan this site again" in the site panel; a new run keeps the earlier results of other sites.
9. [x] Use the full screen width: tables fill the window and scroll inside, header row stays;
   the content and table of every view have the same width; laid out for 1920×1080, also at
   125% scale (1536×864).
10. [x] Read-only rule test (`tests/readOnly.test.ts`): GET only, one client, read scopes only.
Not checked live: a run against a real tenant (item 9 of the status file).

## Install and automatic update (agreed 2026-12-10, D-013)
1. [x] Package: `server.mjs` bundle (no `node_modules`), `dist/`, `package.json`, start files.
2. [x] Data and settings in `%LOCALAPPDATA%\M365 Governance`, outside the mirrored app folder.
3. [x] `install.ps1` one-line bootstrap + `tools/install-main.ps1`: Node 24+ (tries Node 26, D-018) and language-mode
   checks, latest release, `SHA256SUMS`, mirror, shortcuts, `settings.env` template.
4. [x] `tools/update.ps1`: latest release at each start, backup and undo on a failed copy,
   `-To vX.Y.Z`, `"autoUpdate": false` in `update.json`; never fails the start.
5. [x] `Start M365 Governance.cmd` and `update.cmd`.
6. [x] Pester tests (`npm run test:ps`); README, CHANGELOG, DECISIONS.
7. [ ] Repo public after the history check (operator), first release, install run from it.

## Modules (agreed 2026-12-10: 1a now, 2a one run file, 3a scopes per module; D-011)
SharePoint is the first module; others come later. A new module adds files and does not change
the SharePoint code.
1. [x] Module registry, total over `ModuleId`: `shared/registry.ts` (views, rules, item facts),
   `server/modules/registry.ts` (collectors, scopes), `src/modules/registry.ts` (icons, item panel).
2. [x] Folders per module: `shared/modules/sharepoint/`, `server/modules/sharepoint/`,
   `src/modules/sharepoint/`; the run, store, API, CSV, table and item panel stay common.
3. [x] Run store: `items`, `rows` and `errors` carry a `module` column; a run records its modules;
   coverage per module.
4. [x] API and UI: views addressed as `<module>/<view>`; item detail at
   `/api/runs/:id/items/:module/:itemId`; the findings view lists every module (a Module column
   appears when there is more than one).
5. [x] Scopes per module, asked only for the modules in `M365GOV_MODULES`; `tests/readOnly.test.ts`
   checks every module's scopes.
6. [x] Golden tests before the move (rows, findings, demo hashes) give the same output after.
7. [x] Navigation grouped by module: a section per module, subsections per module (kit AppShell sections).
8. [ ] Next modules, in this order unless the operator says otherwise: OneDrive, Teams, Exchange,
   Entra ID, Power Platform. [~] Operator "1a" (2026-12-12): OneDrive (usage report, owner state)
   and Teams policies (PowerShell MicrosoftTeams, baseline) built 2026-12-12, not tried on a tenant.

## Not in v1
OneDrive, Teams chat files, external users report, scheduled runs, multi-tenant, any
remediation (changing links or permissions).

## Policy reads with PowerShell (agreed 2026-12-10, D-012; after the install script and design checks)
1. [x] (2026-12-11, from the docs) Test which settings Graph gives with `.Read` scopes (SharePoint tenant settings, Teams,
   Exchange, Purview); list each setting with its source: Graph read scope or PowerShell.
2. [~] (built 2026-12-11; the token is not given, D-026) PowerShell runner: `Get-` allow-list in code, argument list, no shell, token on stdin,
   output as JSON checked with a schema; rule test for the allow-list; works in Constrained
   Language mode or says why not.
3. [x] (2026-12-11: SharePoint 16.0.27814.12015 and ExchangeOnlineManagement 3.11.1, both in Windows PowerShell 5.1; token files not ruled out, needs a live probe) Module names, versions and token sign-in support checked on powershellgallery.com.
4. [~] (SharePoint tenant settings built 2026-12-11; Teams, Exchange and Purview policies later) SharePoint tenant settings module (first), then Teams policies, then Exchange Online and
   Purview policies; each stored in the run file with its own risk rules.
5. [x] (2026-12-11: tools/check-powershell.ps1, README) Machine check script: PowerShell modules present; README: view-only admin role advice.

Change asked by the operator (2026-12-11, agreed with "1b"; D-026, amends D-012): the
PowerShell part signs in by itself, with a separate account, inside PowerShell; it never gets the
dashboard's token. Proposed shape:
6. [~] (built 2026-12-11; operator "1a": the process shares the server window, sign-in windows are separate, D-026; not tried live) PowerShell session (operator "1", 2026-12-11: a visible PowerShell window that opens
   Microsoft's sign-in window): the server starts one PowerShell process in its own visible window
   (argument list, no shell) that stays open for the run. "Connect PowerShell" in the dashboard makes it run the module's own
   `Connect-` sign-in (for example `Connect-SPOService -Url https://<tenant>-admin.sharepoint.com`),
   where the operator picks the separate admin account. The session lives in that process only; a
   check that the modules keep no token file (D-009), or the module is left out.
7. [~] (built 2026-12-11) Allow-list: `Connect-*` and `Disconnect-*` of the listed modules, and named `Get-*` commands,
   with fixed parameters; output as JSON, checked with a schema; rule test fails on any other verb.
8. [~] (built 2026-12-11: Settings, PowerShell) Status in the dashboard: PowerShell connected or not, the account, the modules. Without a
   session the run continues and each PowerShell fact shows "Not readable: PowerShell not
   connected", never "no finding".
9. [~] (built 2026-12-11; property names from the Set- docs, not tried on a tenant) First reads (where Graph has no read): `Get-SPOTenant` (tenant sharing settings),
   `Get-SPOSite` per site (restricted access control, unmanaged-device policy, lock state, sharing
   capability); Exchange Online `Get-Mailbox`/`Get-EXOMailbox` for shared mailboxes that hold a
   license (Licenses module). Teams and Purview after. Operator "1b" (2026-12-11): `Get-SPOSite
   -Identity` (the policy values come only per site) reads every listed site in a run, not only
   the sites the detailed scan picks. Operator "2a, 3a, 4a" (2026-12-11): the site finding is
   "Site allows Anyone links" (medium), not "more open than the tenant"; site locked, Anyone links
   without restricted access and licensed shared mailbox stay low; a run gets a Stop that also
   stops the PowerShell site step.

## One row per site, expandable (agreed 2026-12-10: 1a all three views, 2a CSV per row; D-014)
Today the Findings and Sharing links views show a row per link or folder, so one site fills many rows.
1. [x] Findings view: one row per site: highest risk, site, a tag per finding kind with its count
   ("Anyone link that can edit ×3", "No site label"), number of findings. Built when the site is stored.
2. [x] Expand a row: its findings below it (kind, folder or file, risk), loaded from the rows API
   only when opened; keyboard: the row's expand button, `aria-expanded`.
3. [x] Filter and search still find a site by a folder or file name inside it; sort by the site row.
4. [x] Same grouping in Sharing links and Broad access.
5. [x] CSV export: one line per finding, as today.
6. [x] Tests: groups per site, tags, item rows; stored rows and golden hashes unchanged (grouped per query).

## Governance features and Licenses (D-015, D-016; operator chose 1b, 2b on 2026-12-11)
Plan agreed 2026-12-11 with the order changed ("1b"): step 5 (Licenses) first, then 1–4, then 6–10.
Script safety for step 3: dry run (`-WhatIf`) by default, `-Apply` to change (operator, "2a", 2026-12-11).
Each step: read scopes only (D-006), demo data, tests, CHANGELOG line, STATUS row; a step that adds
a scope adds it to README → Configuration and `tests/readOnly.test.ts` checks it.

Phase A — from the data a run already holds (no new scope)
1. [x] Compare runs (D-019; done in code 2026-12-11): each finding gets "first seen" (the earliest run that had it); a run shows
   New and Closed findings against the run before it; a "Changes" view per module.
2. [~] (built 2026-12-11; not tried on a tenant) Action list (CSV): one line per selected finding: site, what to change, why, risk.
3. [~] (built 2026-12-11; PnP parameter names and -WhatIf support not checked on a tenant) PowerShell fix script (D-016): built from the same selection, downloaded as a `.ps1`.
   Safety: every command runs with `-WhatIf` unless the operator starts it with `-Apply`; the
   script names the tenant and stops on another tenant; one command per finding with its site
   in a comment; only commands from an allow-list in code (rule test); no command removes a
   site or a file. The server never runs it (test: no child process, no PowerShell host).
4. [ ] Exposure score per site and for the tenant, from the risk rules (weights in one table),
   and Copilot readiness: sites where broad access or Anyone links meet unlabelled content.
   [~] Built 2026-12-11. Operator "6a", "7a" (2026-12-11): the tenant score is the mean of the
   scored sites; a partly read site gets no score, like "not readable" and "scan due", and its
   Exposure cell says why ("Not scored: partly read"); the tenant summary counts each reason.
   Operator "8a": in a highest-first sort the unscored sites come first, so unread sites are not missed.

Phase B — new reads
5. [x] Licenses module (Entra ID; done in code 2026-12-11, not yet run on the tenant): subscribed SKUs, assigned and unused counts, users with a
   license and no activity (usage report, Reports.Read.All); last sign-in only with
   AuditLog.Read.All and Entra ID P1, else "not available" (not "never").
6. [ ] Guests: guest users, invite state, last sign-in (same P1 rule), the sites and groups
   they can reach (User.Read.All, GroupMember.Read.All).
   [~] Built 2026-12-11 (groups; off by default). Operator "4a", "5a" (2026-12-11): levels kept
   (not signed in 90 days: medium; 10+ groups: medium; invite not accepted 30 days: low); the
   sites they can reach come later, through each group's own site.
7. [ ] Groups and Teams module: owners, owner-less groups, public groups, guests in groups,
   inactive teams (Group.Read.All, Team.ReadBasic.All, usage report).
   [~] Built 2026-12-11 (off by default; not tried on a tenant): Group.Read.All,
   GroupMember.Read.All, Reports.Read.All; "has a team" from the group, so no Team scope. Levels
   proposed: no owner high, one owner low, public with guests medium, public low, no activity 180
   days medium. Direct members only. Operator "3a" (2026-12-11): levels kept.
8. [ ] SharePoint tenant settings baseline: sharing level, default link type, link expiry,
   guest settings against a recommended baseline, a finding per gap
   (SharePointTenantSettings.Read.All). Settings Graph does not give wait for D-012.
   [~] Built 2026-12-11 (off by default; not tried on a tenant): 14 settings in one baseline table,
   7 from Graph, 7 wait for PowerShell (OneDrive sharing, default link type and permission, Anyone
   link expiry, guest reauthentication, guest expiry, unmanaged devices). Operator "1a"
   (2026-12-11): levels kept (Anyone sharing high; resharing, guest same account, legacy
   authentication medium; domain limit, sync on domain-joined PCs, idle sign-out low). Operator
   "2a": the status reads "Not available (needs PowerShell)", without the decision id.
9. [ ] Storage: inactive sites, archived sites, storage per site and a cost estimate from a
   price per GB the operator sets (setting, no fixed price in code).
   [~] Built 2026-12-11 (not tried on a tenant): Storage view and summary, price per GB per month
   in Settings (1 GB = 1024³ bytes). Archived sites left out: the usage report has no archive
   state (Graph beta `archivalDetails` to test on the tenant). Operator "4a, 5a, 6a"
   (2026-12-11): price per GB per month, 1 GB = 1024³ bytes, no cost column per site for now.
10. [ ] Permissions: items with broken inheritance and access per user ("what can this person
    reach"), with read calls only; first a probe of which calls work with Sites.Read.All
    (D-006 leaves out `/sites/{id}/permissions`). Last, because it reads the most.

11. [x] Product names (operator "2a", 2026-12-11): `npm run skus` copies Microsoft's product list
    (MIT) into `shared/modules/licenses/skuNames.json`; the collector stores the name with the item,
    so the list stays out of the dashboard bundle.
12. [x] Site report for the site owner (operator "1a", 2026-12-11): the item panel of a site offers
    "Download site report": one self-contained HTML file (no scripts, no web requests, under 10 MB)
    with the run date, the site's findings with reason, its links, broad access, labels, owners and
    what could not be read. Every tenant value is HTML-escaped (test with hostile values). The tool
    never uploads it (D-006): the operator puts it in the site's Site Pages, readable by owners only,
    or sends it to the owner. An SPFx web part that reads live is not planned (it needs the app
    catalog and its own package).

Operator, before Phase B: add the new delegated permissions to the app registration and grant
admin consent; the README lists them.

## Licenses: account end date (operator asked to plan it, levels "2a" 2026-12-11; D-024; built)
Built as planned, except: the end date is a separate GET (a 403 leaves the user list whole), and
the run fact is a run note (no end date readable, or none set for a licensed user).
Entra Connect does not sync the AD `accountExpires` by default; Entra ID has `employeeLeaveDateTime`,
which Connect Sync or Cloud Sync fills only when IT maps an AD attribute to it (Microsoft Learn,
lifecycle workflow sync attributes, 2026-11-19). Read: `User-LifeCycleInfo.Read.All`, and the
signed-in account needs Lifecycle Workflows Administrator or Global Reader.
1. [x] Collector (server/modules/licenses): add `employeeLeaveDateTime`, `onPremisesSyncEnabled` and
   `accountEnabled` to the user `$select`; scope `User-LifeCycleInfo.Read.All` (read). On 403 or a
   missing role, read the users again without it and mark the end date "Not available", as
   signInActivity does without Entra ID P1.
2. [x] Model: per user `leaveDate` (null), `leaveKnown` (false when not readable); a run fact "end
   dates set for N of M users" so an empty column reads as "not synced", never as "no end date".
3. [x] Findings (levels agreed "2a"): license after the end date (medium); account still enabled after
   the end date (medium); end date within 30 days, license to reclaim (low).
4. [x] Licensed users view: column "Leaves on" (date, "Not set", "Not available"); user panel fact
   with the source (synced from AD or cloud only). ROWS_VERSION bump.
5. [x] Demo: invented end dates for a few users, from the user index (no new random draw, golden
   hashes stay).
6. [x] Tests: collector (fields, 403 fallback), rules (each finding, date edges), rows; readOnly
   test holds. Docs: D-024, README permissions table and feature text, CHANGELOG, STATUS.

## First start without setup (operator "1c" and "2b", agreed "yes" 2026-12-11; D-023)
Settings became a window (operator, 2026-12-11): tabs on the left, drag, resize, inner scroll,
section titles, X to close.
Without IDs in `settings.env`, the tool signs in with Microsoft's public app (Microsoft Graph
Command Line Tools) and takes the tenant from the sign-in. The Settings panel connects an own app
registration later. Proposed D-023 (amends D-002).
1. [x] Config: no IDs is no longer an error; the server starts in "public app" mode with the
   `organizations` authority. Fix the start message: it names `settings.env`, not `.env.example`.
2. [x] Sign-in: the tenant ID comes from the signed-in account; a stopped run continues only for
   the tenant it belongs to (no mixed runs).
3. [x] SharePoint REST (labels, files that cannot take a label, broad access, sharing link groups)
   needs a SharePoint token. If the public app cannot get one, those steps fail with the reason
   "connect an own app registration" and the site shows as partly read, never "no findings".
4. [x] Settings panel "App registration": shows the mode; "Find app registrations" lists the
   tenant's app registrations with a public client redirect (GET `/applications`, scope
   `Application.Read.All`, asked only at that click); "Use this one" or a pasted client ID writes
   `settings.env` (local file, never the tenant) and restarts the sign-in. "Use Microsoft's public
   app" goes back.
5. [x] Install bootstrap without a final line break (done in the tree, commit with this change).
6. [x] Tests: config, sign-in mode, settings route (guard, ID format), readOnly test still holds.
   Docs: D-023, README (first start, permissions), CHANGELOG, STATUS.

## Failed requests in the app (operator "2a", agreed "yes" 2026-12-11)
Today a failed request shows only in the console window (one line per try); the run stores only
item errors (`errors` table: module, item, step, message). The operator sent photos of the console.
1. [x] Run file: a `request_failures` table, one row per (status, place): count of tries, first and
   last time, last message. Place = host and path as `where()` gives it (no query, no page token,
   a download address as its host only). Written by the client's `log` hook for the run's client.
2. [x] API: the run detail gets `requests`: the 20 rows with the most tries, and the total.
3. [x] Banner: one line "N requests failed" under the coverage text, with a "Show" disclosure: a
   row per (status, place) with the count and a cause and fix from one wording table by status:
   401/403 permission or app registration (Settings, App registration); 429/503 Microsoft is busy
   or throttles, try later; 500/502/504 a fault at Microsoft, check Service health; no answer:
   network. A request that later succeeded is counted as "retried", not as "failed".
4. [x] Demo run: invented failures (one 503 retried, one 403) so the line and the panel show.
5. [x] Tests: store (counts, no query or token in a place), API shape, wording table total over the
   statuses; `check:a11y` opens the disclosure. Docs: CHANGELOG, README, STATUS.

## One current view: append and update (operator, agreed "1a" 2026-12-11; D-025)
"Get rid of the drop-down menu on the top right. The app should [show] all data from all runs and
always the most recent for the same content … always append + update." Amends D-007 (D-025).
Today a run already keeps an earlier run's results for a quiet site. Data is lost in 3 places: a
site with new activity is emptied to "not scanned yet" until the scan reaches it; a site missing
from this run's list (report failed or left it out) drops out; the run picker shows older runs.
1. [x] Carry forward: every item of the newest earlier run that this run did not read keeps its
   last results, with its own scan date. A site with new activity keeps its old findings, marked
   "scan due" (not "safe"), until it is scanned again. A site missing from this run's list keeps
   its results, marked "not in the latest list since <date>"; it is never removed.
2. [x] (the existing compare; compare.test.ts holds "closed only when read in full") Rescan replaces: an item read in full gets its new findings; findings it no longer has are
   "closed" in Changes; new ones are "new". Partly read: old findings of the unread parts stay,
   shown as "not checked" (D-005), never as closed.
3. [x] A run that stops or fails still carries every item forward, so the newest run is never
   smaller than the one before.
4. [x] UI: remove the run picker; the app always shows the newest run. The banner says the last
   run date and how many items were read in this run and how many carry an older scan date. Each
   row keeps its "Scanned" date column.
5. [x] Old run files stay on disk as history (Changes compares with them). No retention change.
6. [x] (collect.test.ts, listing.test.ts; carryForward is common code, the same for every module) Tests: carry-forward (pending, missing, failed run), rescan closes and adds, licenses module
   the same; golden demo hashes kept. Docs: DECISIONS, README, CHANGELOG, STATUS.

## Second source for the site list (operator "2a", agreed "yes" 2026-12-11)
The site list comes from the usage report only (file, then paged). Both failed on 2026-12-11 with
502 and 503 at Microsoft. A second source is read only when both fail.
1. [~] (command built; waits for the operator's run) Check first, on the target machine, read-only: a probe command (`npm run probe:sites`)
   signs in and asks Graph for the first page of `GET /v1.0/sites/getAllSites` and of
   `GET /v1.0/sites?search=*`, and prints the status and the count only (no names). Record which one
   answers with a delegated sign-in in DECISIONS.md. Stop the track if neither does.
2. [ ] Collector: after the report fails, read the site list from the source that answered. Its
   sites have no usage facts (activity, storage, file and link counts): they show as "Not
   available", never 0, and the banner says the list came from the second source.
3. [ ] Tests with Graph fakes (report fails, second source pages, fields not available); readOnly
   test holds (GET only, `*.Read*` scopes). Docs: DECISIONS, README, CHANGELOG, STATUS.
