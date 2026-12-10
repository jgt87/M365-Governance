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

## Proposed: install script and automatic update (not agreed yet, 2026-12-10)
Same behaviour as the operator's other Windows tools: one-line install, update at each start.
1. [ ] Release package: built `dist/`, `server/`, `shared/`, `package.json`, production
   `node_modules` (tsx becomes a runtime dependency), `version.txt`, `manifest.json`.
2. [ ] Data folder outside the app folder: `%LOCALAPPDATA%\M365 Governance\data` for an
   install, because the update mirrors the app folder and would delete `data\`.
3. [ ] `install.ps1` (one-line bootstrap) + `tools/install-main.ps1`: check Node, download the
   latest release, check `SHA256SUMS`, mirror into `%LOCALAPPDATA%\Programs\M365 Governance`,
   Start menu and desktop shortcuts.
4. [ ] `tools/update.ps1`: git clone → `pull --ff-only`; install → compare `version.txt` with the
   latest release; backup and undo on a failed copy; `-To vX.Y.Z` to go back; `"autoUpdate":
   false` in `config\m365gov.local.json`; never fails the start.
5. [ ] `Start M365 Governance.cmd` (update, start the server, open the browser) and `update.cmd`.
6. [ ] Pester tests for the bootstrap and the updater; README, CHANGELOG, DECISIONS entry.
Open: how a machine downloads from the private repo; Node installed or shipped.

## Not in v1
OneDrive, Teams chat files, external users report, scheduled runs, multi-tenant, any
remediation (changing links or permissions).
