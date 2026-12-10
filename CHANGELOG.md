# Changelog

All notable changes to M365 Governance. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions follow [SemVer](https://semver.org/).

## [Unreleased]

### Added
- Findings, Sharing links and Broad access show one row per site, with a tag for each kind of finding, link or grant and its count. Expand a site to see each row in it, with the same filter. The CSV export still has one line per finding, link or grant.
- The side menu has a section per area: the SharePoint views sit under "SharePoint", grouped as Inventory, Access and sharing, and Protection. A section folds with its heading.
- Project scaffold (web-react: React 19 + TypeScript + Vite + Tailwind v4 web app) with tests, CI and release script.
- Local server on 127.0.0.1:5230 that serves the dashboard and a read-only JSON API; requests from other sites are refused.
- Sign-in as a tenant administrator in the system browser; the sign-in is kept encrypted for the Windows user.
- Collection run: reads all sites from the SharePoint usage report, then per readable site the owners, sharing links, broad access ("Everyone", "Everyone except external users", large groups) and file label counts. Each run is kept as a snapshot in `data/`.
- Sites the account cannot read are listed as "Not readable", with the link counts the usage report gives.
- Risk level (high, medium, low) with its reason for each finding.
- Dashboard with Findings, Sites, Sharing links, Broad access and File labels views, filters, sorting, a site detail panel and CSV export.
- Demo mode (`npm run demo`) with an invented tenant, so the dashboard works without sign-in.
- A check script for a managed machine (`validation/Check-TargetMachine.ps1`): it tests whether the tool can run there and writes a log that is safe to send.
- Large tenants: the usage report lists and scores every site; the detailed scan then reads the highest-risk sites first, up to a limit per run (`M365GOV_SITES_PER_RUN`, 5,000). Sites with no activity since their last scan keep their earlier results.
- A stopped run (closed window, crash) continues with "Continue collection".
- "Scan sites": paste site addresses or import a CSV file (at most 5,000 sites) and scan only those; "Scan this site again" in the site panel. Other sites keep their earlier results.
- Tables load one page of 100 rows at a time from the server, with a pager; filter, sort and CSV export cover all rows of the run.
- Requests to Microsoft slow down together when Microsoft asks the tool to wait (HTTP 429 or 503).
- A test fails when the code could change the tenant: a network call outside the read-only client, a method other than GET, or a write permission.
- Install with one command from the public repo (`install.ps1`), and an update to the latest release at each start; `update.cmd -To vX.Y.Z` goes back. Each download is checked against `SHA256SUMS`. Settings and run data stay in `%LOCALAPPDATA%\M365 Governance`.
- Modules: SharePoint is now one module, and later modules (OneDrive, Teams, Exchange, Entra ID, Power Platform) plug in beside it. `M365GOV_MODULES` turns modules on; sign-in asks only for the permissions of the modules that are on, and one run reads them all into one run file.

### Changed
- Sign-in tokens stay in memory only; nothing is written to disk, and an old token cache file is removed at start. Sign in at each start.
- Each run is now one SQLite file in `data/runs/`, not a JSON snapshot.
- The data folder is encrypted for the Windows user (EFS) at each start; the server does not start when encryption is not possible. The machine check script tests EFS in place of DPAPI.
- The tables use the full width of the window and scroll inside, with the header row in view; every view has the same width.
- The coverage banner counts per module, and the site panel is now the item panel. Runs from before this change cannot be opened; run a new collection.
