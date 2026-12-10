# Changelog

All notable changes to M365 Governance. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions follow [SemVer](https://semver.org/).

## [Unreleased]

### Added
- The Sites table has a "Scanned" column: when each site was last scanned in detail. "(earlier run)" marks a site with no activity since, whose results this run kept from an earlier run. Open runs show it too.

## [0.1.0] - 2026-12-11

### Added
- Install with one command from the public repo (`install.ps1`), and an update to the latest release at each start; `update.cmd -To vX.Y.Z` goes back. Each download is checked against `SHA256SUMS`. Settings and run data stay in `%LOCALAPPDATA%\M365 Governance`.
- Local server on 127.0.0.1:5230 that serves the dashboard and a read-only JSON API; requests from other sites are refused.
- Sign-in as a tenant administrator in the system browser. Sign-in tokens stay in memory only: nothing is written to disk, so you sign in at each start.
- Collection run: reads all sites from the SharePoint usage report, then per readable site the owners, sharing links, broad access ("Everyone", "Everyone except external users", large groups) and file label counts. Each run is one SQLite file in `data/runs/`.
- The data folder is encrypted for the Windows user (EFS) at each start; the server does not start when encryption is not possible.
- Sites the account cannot read are listed as "Not readable", with the link counts the usage report gives.
- Risk level (high, medium, low) with its reason for each finding.
- Dashboard with Findings, Sites, Sharing links, Broad access and File labels views, filters, sorting, an item panel per site and CSV export. The tables use the full width of the window, scroll inside with the header row in view, and load one page of 100 rows at a time from the server; filter, sort and CSV export cover all rows of the run.
- Findings, Sharing links and Broad access show one row per site, with a tag for each kind of finding, link or grant and its count. Expand a site to see each row in it, with the same filter. The CSV export still has one line per finding, link or grant.
- The side menu has a section per area: the SharePoint views sit under "SharePoint", grouped as Inventory, Access and sharing, and Protection. A section folds with its heading.
- Large tenants: the usage report lists and scores every site; the detailed scan then reads the highest-risk sites first, up to a limit per run (`M365GOV_SITES_PER_RUN`, 5,000). Sites with no activity since their last scan keep their earlier results.
- A stopped run (closed window, crash) continues with "Continue collection".
- "Scan sites": paste site addresses or import a CSV file (at most 5,000 sites) and scan only those; "Scan this site again" in the site panel. Other sites keep their earlier results.
- Requests to Microsoft slow down together when Microsoft asks the tool to wait (HTTP 429 or 503).
- Modules: SharePoint is one module, and later modules (OneDrive, Teams, Exchange, Entra ID, Power Platform) plug in beside it. `M365GOV_MODULES` turns modules on; sign-in asks only for the permissions of the modules that are on, and one run reads them all into one run file.
- Demo mode (`npm run demo`, or `--demo` on the start file) with an invented tenant, so the dashboard works without sign-in.
- A check script for a managed machine (`validation/Check-TargetMachine.ps1`): it tests whether the tool can run there, EFS included, and writes a log that is safe to send.
- A test fails when the code could change the tenant: a network call outside the read-only client, a method other than GET, or a write permission.

