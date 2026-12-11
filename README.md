# M365 Governance

A local reporting tool that shows a Microsoft 365 administrator who can reach what in
SharePoint, how it is shared and how it is labelled, for one tenant.

Status: v1 built and checked on invented demo data; not yet run against a live tenant.

## Install
On the target machine, with Node.js 24 or newer installed, run in a PowerShell window:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/jgt87/M365-Governance/main/install.ps1 | iex"
```
- Node.js: the installer and each start try to put the newest Node 26 in
  `%LOCALAPPDATA%\M365 Governance\node`, for this user only (no admin rights), from nodejs.org,
  checked against its `SHASUMS256.txt`. When that fails (no network, or the machine does not let a
  user folder run programs), they say why and the tool runs on the Node 24 or newer already installed.
- The tool goes to `%LOCALAPPDATA%\Programs\M365 Governance` (no admin rights), with a shortcut
  "M365 Governance" on the desktop and in the Start menu. Each start puts the Start menu shortcut
  back when it is missing. The download is checked against the release's `SHA256SUMS`.
- Settings and run data go to `%LOCALAPPDATA%\M365 Governance` (`settings.env`, `data\`), which
  updates never touch. No setup is needed for the first start: without IDs the tool signs in
  with Microsoft's public app (see Configuration, Sign-in app).
- Each start takes the latest release first. `update.cmd` updates now; `update.cmd -To v0.1.3`
  goes back to a release. Turn automatic updates off with `"autoUpdate": false` in `update.json`.
- Demo without sign-in: `"Start M365 Governance.cmd" --demo` in the app folder.

## Quick start (source)
```bash
npm install
npm run build
npm run demo          # invented tenant, no sign-in: http://127.0.0.1:5230
npm run serve         # live: signs in with Microsoft's public app, or the IDs in .env (see Configuration)
```
Development: run `npm run serve` (or `npm run demo`) and `npm run dev` side by side; Vite on
port 5231 sends `/api` to the server on port 5230.

## Screenshots
All screenshots show the invented demo tenant (`npm run demo`).

Findings, one row per site, in light mode:
![Findings view in light mode](docs/screenshots/findings-light.png)

Sites in dark mode:
![Sites view in dark mode](docs/screenshots/sites-dark.png)

Licenses: products with their Microsoft names:
![Products view](docs/screenshots/licenses-light.png)

The site report for a site owner, to put in the site's Site Pages library:
![Site report for one site](docs/screenshots/site-report.png)

## Features
- Site inventory: every site from the usage report, with owners, last activity, storage, site label and Teams link.
- Sharing links: "Anyone", organisation and specific-people links, with expiry dates.
- File labels: labelled and unlabelled files per site, counted by SharePoint search over the
  file types SharePoint can label (Word, Excel, PowerPoint and PDF), with the other documents
  counted apart, and a finding when the site label does not match the most sensitive label on
  its files. The site panel and the site report count the other documents per file type; open a
  type to see its newest files, with a link to their folder.
- Broad access: sites open to "Everyone", "Everyone except external users" or large groups.
- A risk level (high, medium, low) with its reason for each finding.
- Large tenants: the usage report scores every site; the detailed scan takes the highest-risk
  sites first, up to a limit per run. Quiet sites keep their earlier results. A stopped run continues.
- Scan sites: paste site addresses or import a CSV (at most 5,000), or "Scan this site again".
- Runs: each run is one SQLite file in `data/runs/` (an install: `%LOCALAPPDATA%\M365 Governance\data\runs`); pick one in the header.
- Findings, Sharing links and Broad access show one row per site with a tag per kind of finding; expand a site to see where each one is.
- Changes: what is new, closed or not checked since the earlier finished run of the tenant. A
  finding is "closed" only when this run read its site in full; otherwise it is "not checked".
  Each finding shows when it was first seen (Changes view and the site panel).
- Settings (bottom of the side menu) opens a window to drag and resize, with a tab per part:
  **Appearance** (Mode System, Light or Dark, where System follows the computer, and Theme Blue,
  the default, or Grey; the browser keeps them and the window's place), **Modules** (a switch per
  module: a run reads only the modules that are on, and the side menu shows only their views; the
  tool writes the choice to the settings file, and a module turned on asks for its permissions at
  the next sign-in; at least one module stays on) and **App registration**
  (which app the sign-in uses, and connecting your own, D-023). The version of the tool shows at
  the bottom left of the window. The site report is always light and blue.
- Filters, sorting, a site detail panel and CSV export in every view; tables load one page at a
  time from the server and fill the window.
- Licenses (module `licenses`, off by default): every subscribed product with licenses bought,
  assigned and unused, and every licensed user with account state, last use of a service, last
  sign-in, end date ("Leaves on", Entra ID's `employeeLeaveDateTime`) and source (Active Directory
  or cloud only). Findings: unused licenses, expiring or suspended subscriptions, disabled or
  inactive users with a license, guests with a license, a license or an enabled account after the
  end date, an end date within 30 days (D-024). A value the tenant does not give shows "Not
  available"; an end date that is empty shows "Not set", and a run note says when no licensed user
  has one (Entra Connect does not sync the Active Directory end date unless IT maps it).
  Products show their Microsoft name ("Microsoft 365 E3") beside the code, from a copy of
  Microsoft's product list in the repo; a product the copy does not know shows its code.
- Site report: "Download site report" in a site's panel gives one HTML file with that site's
  findings, links and labels from the run, for the site owner. It has no scripts and loads
  nothing, so SharePoint can show it as a page: upload it to the site's Site Pages library
  (HTML pages must be allowed there) with access for the owners only, or send it. The tool never
  uploads it. The file does not update; it shows the run date.

## Commands
| Command | What it does |
|---|---|
| `npm run serve` | Server on 127.0.0.1:5230 with sign-in and collection |
| `npm run demo` | Same server with the invented demo tenant |
| `npm run dev` | Vite dev server on port 5231 |
| `npm run icons` | Rebuilds `src/styles/kit/kit-icons.js` from the icons the code uses |
| `npm run palettes` | Rebuilds the grey palette (`src/styles/palette-grey.css`) from the kit tokens; run it after a kit sync changes them |
| `npm run skus` | Refreshes the product names (`shared/modules/licenses/skuNames.json`) from Microsoft's product list; prints what was added, removed or renamed and writes only on a change |
| `npm test` · `npm run lint` · `npm run build` · `npm run smoke` | Checks |
| `npm run check:a11y` | WCAG A/AA scan of every screen with the demo tenant, in light and dark, at 1440 and 390 px |

Refresh the product names when Microsoft updates its list (the page says when, under
"Product names and service plan identifiers for licensing"):
1. Run `npm run skus`.
2. If it says "nothing written", stop: the copy is current.
3. Read the lines with `+`, `-` and `~`, then run `npm test`.
4. Add a CHANGELOG line and commit `shared/modules/licenses/skuNames.json`.

New runs show the new names; a run already stored keeps the names it was read with.

Before an install on a managed machine, run `validation/Check-TargetMachine.ps1` there; see
`docs/runbooks/target-machine-check.md`.

## Configuration
Copy `.env.example` to `.env` (an installed tool reads `settings.env` in its settings folder).
Every key has a working default; optional keys switch features off instead of crashing. **Sign
in** opens the Microsoft sign-in page in your browser, always with the account picker, so you can
choose a separate administrator account; you enter your password and MFA there, never in the tool.

### Sign-in app (D-023)
- **No IDs set** (`M365GOV_CLIENT_ID` empty): the tool signs in with Microsoft's public app,
  "Microsoft Graph Command Line Tools", and takes the tenant from the sign-in. Nothing to set up;
  an administrator may have to approve the permissions once on Microsoft's page. Microsoft's
  public app may not get a SharePoint token: the parts that read SharePoint directly (file labels,
  files that cannot take a label, broad access, sharing link groups) then show as "Not readable"
  with that reason, never as "no findings".
- **Own app registration**: one Entra ID app registration (public client, platform "Mobile and
  desktop applications" with the redirect URI `http://localhost`) with the delegated, read-only
  permissions below and admin consent. Connect it in the dashboard: **Settings**, **App
  registration**, then **Find app registrations** (a read that asks once for
  `Application.Read.All`) or enter its client ID. The tool writes the ID to the settings file on
  this computer (the old file stays as `.bak`), never to the tenant, and you sign in again.
- A stopped run continues only for the tenant it belongs to.

| API | Permission | Used for |
|---|---|---|
| Microsoft Graph | Reports.Read.All | All sites from the SharePoint site usage report (beta; one CSV file, JSON pages if that fails) |
| Microsoft Graph | ReportSettings.Read.All | Warn when the report hides site names |
| Microsoft Graph | Sites.Read.All | Site details, libraries, label column |
| Microsoft Graph | Files.Read.All | Shared items and their links |
| Microsoft Graph | GroupMember.Read.All | Site label of group sites, Teams link, group sizes |
| Microsoft Graph | InformationProtectionPolicy.Read | Label names and their sensitivity order |
| SharePoint | AllSites.Read | Role assignments ("Everyone", large groups) |

With the Licenses module on (Settings, Modules, or `M365GOV_MODULES=sharepoint,licenses`), also:

| API | Permission | Used for |
|---|---|---|
| Microsoft Graph | LicenseAssignment.Read.All | Subscribed products and their license counts |
| Microsoft Graph | User.Read.All | Users and their assigned licenses |
| Microsoft Graph | Reports.Read.All | Last use per user from the active user report (180 days) |
| Microsoft Graph | AuditLog.Read.All | Last sign-in; it also needs Entra ID P1, else "Not available" |
| Microsoft Graph | User-LifeCycleInfo.Read.All | End date; the account also needs Lifecycle Workflows Administrator or Global Reader, else "Not available" |

The account must hold the SharePoint Administrator or Reports Reader role. Delegated access
shows only what this account can open: other sites appear as "Not readable" (D-005). The tool
asks for no permission that can write and sends only GET requests (D-006); `tests/readOnly.test.ts`
fails when code could write.

Limits for large tenants (D-007), all optional:

| Key | Default | Meaning |
|---|---|---|
| `M365GOV_SITES_PER_RUN` | 5000 | Sites scanned in detail per run, highest risk first; the rest wait for the next run |
| `M365GOV_LINK_ITEMS_PER_SITE` | 500 | Shared items per site whose links are read; a site over it is marked "Partly read" |
| `M365GOV_OTHER_FILES_PER_SITE` | 200 | Files of a type that cannot take a label, listed per site, newest first (0 lists none); the counts per type are always complete |
| `M365GOV_PARALLEL_SITES` | 8 | Sites scanned at once; requests slow down together when Microsoft asks |
| `M365GOV_DEMO_SITES` | 20 | Sites in the demo tenant |
| `M365GOV_MODULES` | `sharepoint` | Modules a run reads, comma-separated (`sharepoint`, `licenses`); sign-in asks only for their permissions; Settings, Modules writes this line. The demo starts with every module on |

## Privacy
Tenant data stays on this machine, in `data/` (never committed). The tool calls only Microsoft
sign-in and Microsoft Graph, and only reads. Sign-in tokens stay in memory only and are gone
when the tool closes, so you sign in at each start (D-009). The data folder is encrypted for
your Windows user with EFS; the server does not start when that fails (D-010). CSV exports and site reports are
saved where you choose and are not encrypted by the tool.

## Project layout
```
server/          Node server: sign-in, run, run store (SQLite), API
server/modules   one collector per module (sharepoint: usage report, site scan)
shared/          common model, findings, table rows, CSV (used by server and UI)
shared/modules   per module: model, risk rules, rows, views, demo tenant
src/components   UI components
src/modules      per module: view icons, item panel facts, module panels
src/lib          pure logic + co-located *.test.ts
src/styles       tokens.css, base.css (split by purpose)
scripts/         smoke and tooling
```

## Tests
`npm test` runs Vitest over `src`, `server` and `shared`. Collector tests use invented fixtures and a fake `fetch`; no test calls Microsoft.

## Credits
Some collection methods follow PnP script samples (MIT); see `THIRD_PARTY_NOTICES.md`.

## Release
See `AGENTS.md` → Releasing.
