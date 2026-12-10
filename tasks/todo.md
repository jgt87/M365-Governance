# Plan — M365 Governance v1

Goal: one local tool that shows, for one Microsoft 365 tenant, which SharePoint sites exist,
who can reach them, how they are shared and how their files are labelled, with a risk level
per finding. Read-only toward the tenant (core: stay read-only first).

Settled by the operator: D-001 stack, D-002 sign-in, D-003 v1 scope, D-004 palette.

## Open question (blocks step 3)
Delegated sign-in reads only what the signed-in admin account can read. A SharePoint
administrator is not a member of every site, so per-site checks (links, labels, groups) miss
sites the account cannot open. Options:
- a. Full site list from the usage report; per-site checks where readable; other sites marked
  "not readable" in every view (Recommended).
- b. As a, plus import of the CSV files that the admin center's data access governance reports
  export, to fill the gaps (read-only import, files stay unchanged).
- c. Change D-002 to an app registration with application permissions (full coverage).

## Prerequisite (operator, in the tenant)
- [ ] Register one public-client app in Entra ID with delegated, read-only Graph permissions
  (final list from step 1) and grant admin consent. The tool never changes tenant settings.

## Steps
1. [ ] Check every Graph call and its delegated permission against Microsoft Learn; record the
   list in README → Configuration. No call that writes.
2. [ ] Server skeleton: `server/` (Node, run as `node --import tsx`), bound to 127.0.0.1 on a
   fixed port, allow-list static route for `dist/`, Origin/Host check + `X-M365Gov: 1` on POST,
   zod validation on every route. Tests: look-alike origins, `..%2F` 404.
3. [ ] Sign-in: MSAL Node, interactive sign-in in the system browser; token cache sealed with
   DPAPI; `M365GOV_READ_ONLY` is always on (no write scopes requested).
4. [ ] Collectors, each a module with injected `fetch` and tests on fictional fixtures:
   - site inventory (all sites, owners, last activity, storage, site label, Teams link)
   - sharing links (anyone / organisation / specific people, expiry)
   - file labels (labelled vs unlabelled per library; background job with progress, resumable)
   - broad groups ("Everyone", "Everyone except external users", groups above a size limit)
   Retry only GET calls on 429/5xx with backoff and capped `Retry-After`.
5. [ ] Snapshot store: one folder per run under gitignored `/data/snapshots/`, atomic writes,
   schema version in each file. Old snapshots are never overwritten.
6. [ ] Risk model: pure `riskModel.ts`, a table keyed by finding kind → high / medium / low,
   with the reason text. Tests for each kind.
7. [ ] Dashboard (React): overview, Sites table, Sharing links, Labels, Broad access, site
   detail drawer; empty, loading and error states; CSV export (formula-safe). Shared kit parts:
   AppShell, Tabs, SearchBox, MultiSelect, Drawer, Chart, Loading, Toast, Tooltip, Icon.
8. [ ] Demo mode: `npm run demo` serves a fictional tenant (`.example` domains) so the UI works
   without sign-in. Fixtures are invented; no live values.
9. [ ] Checks: typecheck, lint, test, build, smoke, design checks; CommonShared audit clean.
10. [ ] Live run on the tenant (operator signs in); results go only to `/data/`.

## Not in v1
OneDrive, Teams chat files, external users report, scheduled runs, multi-tenant, any
remediation (changing links or permissions).
