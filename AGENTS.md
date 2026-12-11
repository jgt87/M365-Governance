# AGENTS.md — M365 Governance

Agent notes for this repo. Only what can't be read from the code: commands, misleading places,
and anything that had to be corrected twice; settled decisions live in `DECISIONS.md` and are
cited here by id. Keep it under 200 lines; move long
procedures into a skill and area-only rules into `.claude/rules/<area>.md`.

## What this is
M365 Governance: a local reporting tool for one Microsoft 365 tenant. It shows a tenant
administrator which SharePoint sites exist, who can reach them, how content is shared and how
files are labelled, with a risk level per finding. A Node server signs in as the administrator
(delegated, D-002), reads Microsoft Graph and stores each run as a SQLite file under
`/data/runs/`; a React dashboard on the same port shows the runs, one page of rows at a time. It runs on the target machine only and
never writes to the tenant. Plan and progress: `tasks/todo.md`, `docs/STATUS.md`.

## Commands
- Install: `npm install`
- Dev: `npm run dev` (Vite 5231, never 3000/3100) beside `npm run serve` or `npm run demo` (server 5230)
- Icons: `npm run icons` after adding a name to `src/lib/icons.ts`; `npm run app-icon` after a change to `public/favicon.svg` (writes the shortcut icon `tools/app/M365 Governance.ico`)
- Test all: `npm test` · one file: `npx vitest run src/lib/format.test.ts`
- Typecheck: `npm run typecheck`
- Build: `npm run build` (also writes the install package in `package/`: `server.mjs` bundle, `dist/`, start files) · preview the build: `npm run preview -- --port <port>`
- Smoke (install package from the build): `npm run smoke`; it starts the server from `package/`, so run `npm run build` first
- PowerShell tests (installer, updater; Windows PowerShell 5.1, Pester 3.4): `npm run test:ps`
- Design checks (built app, headless Edge or Chrome): `npm run check:design`; views, elements, drag, zoom and context menus in `design-check.json`
- WCAG scan and element contracts with demo data (each view, item panel, open group, Settings tabs, banner, Scan sites; light and dark, 1440 and 390 px): `npm run check:a11y` scans the screens the changes reach (`scripts/a11yScope.mjs`; a new component or folder gets a rule there, else every screen is scanned); `npm run check:a11y:full` scans all and is a release gate; `check:design` has no data and sees the first screen only
- Lint also runs `check-eol` and `decisions.mjs` (copies from CommonShared: change only their CONFIG); a proposed decision gets no `D-0nn` id until its DECISIONS.md entry exists

"Done" means the check commands above pass. Report the command and its output, not just "tests pass".

## Architecture
D-001.
- `server/` — Node server (`node --import tsx`), 127.0.0.1 only: sign-in, run (`collect.ts`, two layers, D-007), site scan, run store (`node:sqlite`, `store/`), JSON API, static `dist/` (allow-list rebuilt when `dist/index.html` changes).
- Modules (D-011): a module is `shared/modules/<id>/` (model, rules, rows, views, demo), `server/modules/<id>/` (collector: scopes, checks, list, scan) and `src/modules/<id>/` (icons, item panel facts), plus one entry in each registry (`shared/registry.ts`, `server/modules/registry.ts`, `src/modules/registry.ts`, and the fix tables in `shared/fixRegistry.ts`, null for a module without fixes), all total over `ModuleId`. Common code never names a module.
- `shared/` — common model, findings, table rows (`rows.ts`), column types (`viewDefs.ts`), CSV; imported by server and UI. Rows are built when an item is stored; the server filters, sorts and pages them. A change to how rows are built (cells, the module's `itemView`) bumps `ROWS_VERSION` in `server/store/runDb.ts`, so old runs rebuild their rows when opened.
- Grouped views (D-014): Findings, Sharing links and Broad access are grouped per item when the server reads them (`/api/runs/:id/groups`, `ViewDef.group`); the stored rows do not change, and the CSV export keeps one line per row.
- `server/modules/sharepoint/collectors/` — one file per report (sites, links, labels, broad access); `fetch` injected; all requests go through `ReadOnlyClient` and the shared `Throttle`.
- `src/` — React dashboard; `src/lib` holds pure logic (format, site list parser, coverage text) with co-located tests.
- Ports: server 5230 (serves the built UI), Vite dev 5231 with `/api` proxied to 5230.

## Invariants (do not relax)
- Read-only toward the tenant: request only `*.Read*` scopes, send only GET, from `ReadOnlyClient` only; `tests/readOnly.test.ts` holds it — a wrong write reaches other people's data (operator, 2026-12-10).
- The data folder is EFS-encrypted at start or the server stops (D-010, `server/store/dataProtection.ts`); SQLite temp data stays in memory — a run file outside it is readable by anyone with the disk.
- Tenant data lives only in gitignored `/data/`; fixtures and demo data are invented, `.example` domains — runs hold real people and links.
- Tokens in memory only: no MSAL cache plugin, no token file (D-009, `server/auth/signin.test.ts`); never log tokens or auth codes — a token is a credential for an administrator.
- A site the account cannot read is shown as "not readable", never as "no findings" — silence would read as safe.

## Conventions & gotchas
Each line: rule — reason (incident, YYYY-MM-DD). A later case rewords the line, never adds one.
- Stop the server by the PID of its `node` process, not the `npm run` task — the npm wrapper stops and its node child keeps port 5230 (stale server, 2026-12-10).
- Never name a non-UI module or folder `views`, `pages`, `components` or `screens` — the import-arrow rule in `tools/project-rules.check.mjs` reads it as UI (shared/views.ts, 2026-12-10).
- Never write the operator's own name, user name or tenant name (from screenshots or paths) in files, comments, commits or replies; add a new word's SHA-256 to the gitignored `private-terms.sha256`, which `tests/privateTerms.test.ts` checks — the repo is public (operator, 2026-12-11).
- The demo generator draws random numbers in a fixed order; keep the order in a refactor — golden hashes in `shared/modules/sharepoint/rules.test.ts` and `golden.test.ts` fail otherwise (split, modules, 2026-12-10).

## House rules
- Every user-relevant change gets a line in `CHANGELOG.md` under `Unreleased`, in the same change.
- Never edit or delete user-provided source data; write derived files next to it.
- No assistant or AI-vendor names in code, UI, docs, metadata or commits; no AI attribution trailers.
- Local servers: pass the port explicitly; never use 3000 or 3100 (reserved on this machine).
- Keep `docs/STATUS.md` current in the same turn the state changes.
- Before a public push: repo-local noreply git email, grep for `C:\Users\` paths and logs.

## Releasing
1. Push, and let CI finish green for HEAD.
2. `npm run release -- patch` (or `minor`, `major`, `X.Y.Z`): a dry run that shows the CHANGELOG section and what is not ready.
3. `npm run release -- patch --apply`: moves `Unreleased` under the version (an empty one is refused) and the README's release links to it, bumps it, runs typecheck, lint, test, build and smoke, commits, tags, zips the package with `SHA256SUMS`, writes the notes, pushes and publishes the GitHub release, then checks the published package. The package is the built `dist/`; a site deployed by its host (Vercel builds `dist/`) still gets the tag and the release. Add `--not-verified "..."` for what was not checked live.

The release refuses an unclean tree, a deleted `.env.example` included. A HEAD that changes only Markdown has no CI run; the script accepts it on the CI result of the commit before it.

## Keeping docs in step
- README lists features and commands that exist in code; update both together.
- Version lives in: `package.json`. Bump all of them together.

<!-- commonshared:begin (managed by __CommonShared/sync; edit it there, not here) -->
## Shared practices
This project follows the generic best practices in `C:/Files/Apps/__CommonShared`. This file
and the project's own DESIGN.md / PRODUCT.md win where they are more specific.
- Conventions: its `docs/` (visual design 01, interaction 02, testing 04, structure and
  release 05, code organisation 08, change management 09, gitignore 11, line endings 12,
  agent workflow 14, lessons learned 15, UI fixes 17).
- Rules: `.claude/rules/commonshared-*.md` are managed copies of its `rules/` (loaded by
  file type; refreshed at session start and by its sync). Do not edit them: put this
  project's own rules in `.claude/rules/project-<area>.md`, which win on conflict.
- Starters: its `templates/` (tokens, gitignore, gitattributes, editorconfig, check scripts,
  design-rule tests). Copy in; do not link.
- UI kit: take only the parts of its shared kit (`templates/shared-kit`) this project uses:
  `node C:/Files/Apps/__CommonShared/sync/kit.mjs list`, then `add <kit folder> <part>... --apply`.
  `unused .` lists kit files nothing here loads; delete them only on the operator's word.
  Kit files are changed there, not here, and reach this project by its sync. Values only this
  project needs go between the `kit:project` markers.
- Decisions: the operator's settled decisions and every deviation from a shared rule are
  entries in `DECISIONS.md` (its docs/09 §8); elsewhere cite the id (`D-001`), never restate it.
- Audit: `python -I C:/Files/Apps/__CommonShared/.claude/skills/new-project/scripts/check_project.py .`
- A lesson learned here that would hold in any project goes in `tasks/lessons.md` (rule,
  Why with date, check). It is pulled upstream into the shared lessons, which load at every
  session start through the shared-lessons hook.
<!-- commonshared:end -->
