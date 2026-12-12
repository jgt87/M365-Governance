# Changelog

All notable changes to M365 Governance. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions follow [SemVer](https://semver.org/).

## [Unreleased]

## [0.3.14] - 2026-12-12

### Added
- Settings, Tenant: enter the tenant name (the name before .onmicrosoft.com) and the tenant ID, and save them in the settings file on this computer. A value with a space before or after is refused. The sign-in and Microsoft Teams PowerShell go to that tenant ID; SharePoint PowerShell connects to the tenant name's admin address without a dashboard sign-in first. Saving a different tenant ID signs out, ends the PowerShell sessions and shows only that tenant's results; the results of the other tenant stay on this computer and come back when you switch back.
- `validation/Probe-PowerShell.ps1`: runs the app's own PowerShell host the way the app does, connects each module you name, runs the same Get- reads and writes a masked log: every line PowerShell writes (also the error output the app hides), how long the sign-in takes, sign-in files written to disk and the form of each value. Use it when "Connect" in Settings, PowerShell does not sign in.

### Changed
- The Settings window is resized by a bar along its bottom edge, which changes the height only (drag, or Up and Down on the bar); the corner grip is gone.
- The sub-sections in the side bar (Inventory, Access and sharing, Protection) sit on a thin line under their section's icon, and each one folds with its own button; a folded sub-section shows how many views it holds, the open view marks the line, and a folded sub-section opens when the open view moves into it.

### Fixed
- Settings, PowerShell shows for each module whether it is installed on this computer before you connect. A missing module says "Not installed" with the Install-Module command to run in Windows PowerShell, and its Connect button is off. A failed Connect shows its reason on that module's row.
- The install package now holds `tools\check-powershell.ps1`, which the README names.
- The table header and row colours now reach the right edge of the table; an empty strip for a scroll bar cut them short.

## [0.3.13] - 2026-12-12

### Added
- OneDrive module (off by default): every OneDrive with its owner's account, last activity, files and storage, and findings for a disabled or missing owner, no activity for 180 days, storage nearly full and a guest owner. Values the report does not give show "Not available"; names the report setting conceals are never matched. It needs Reports.Read.All, ReportSettings.Read.All and User.Read.All.
- Teams policies module (off by default): the tenant's Teams settings for guest and external access, meetings and messaging against a recommended baseline, with a finding for each setting that differs. It reads with PowerShell: connect "Microsoft Teams" in Settings, PowerShell. Teams Reader or Global Reader is enough.
- Settings, PowerShell lists Microsoft Teams, and `tools/check-powershell.ps1` checks the MicrosoftTeams module (7.9.0 or newer).

## [0.3.12] - 2026-12-12

### Added
- A run can be stopped: Stop in the run area ends it after the calls in progress; the next collection continues it.
- The run banner counts the requests to Microsoft that failed or worked only after a retry. "Show the requests" lists them per status and place, with the likely cause and the fix. You no longer need the console window to see them.
- The banner says how many items show the results of an earlier scan, and how many are no longer in the latest list but kept.
- Sites: an exposure score from 0 to 100 for each site, from its findings, and the tenant score above the table. A site not read in full has no score; its Exposure cell says why ("Not scored: not readable", "scan due" or "partly read"), and the summary counts each reason.
- Sites: a "Copilot risk" column marks the sites where broad access or Anyone links meet files with no sensitivity label.
- Findings: select findings with a check box per finding, per site or for the whole page, and download them as an action list (CSV) with the site, what to change, why and the risk.
- Findings: download a PowerShell fix script for the selected findings. It changes nothing unless you start it with `-Apply`, stops when you are signed in to another tenant, and only removes Anyone sharing links, never a site or a file. The tool never runs it.
- Settings has a PowerShell tab: connect SharePoint Online and Exchange Online PowerShell with a separate account in Microsoft's own sign-in, see the state, and disconnect. PowerShell runs only named Get- commands from a fixed list (D-026).
- Tenant settings shows the 7 settings that only PowerShell gives. Without a PowerShell connection they show "Not readable: PowerShell not connected", never a finding.
- Each site shows its PowerShell settings (sharing, unmanaged devices, lock state, restricted access control), read for every listed site in a run, with 3 new findings: site allows Anyone links, site locked, Anyone links without restricted access control.
- Licensed users show whether the account is a shared mailbox; a licensed shared mailbox is a finding.
- `tools/check-powershell.ps1` checks the machine for the PowerShell reads: Windows PowerShell, the language mode and the two modules. It installs nothing.
- Storage view for SharePoint: storage used, last activity and inactive sites per site, with total storage, inactive storage and an estimated monthly cost above it. Set the price per GB in Settings, Storage price; without a price no cost is shown.
- Groups and Teams module (off by default; turn it on in Settings, Modules): every Microsoft 365 group and its team with owners, members, guests, visibility, created date and last activity, with findings for groups with no owner or one owner, public groups, public groups with guests and groups with no activity for 180 days. It needs the permissions Group.Read.All, GroupMember.Read.All and Reports.Read.All.
- Tenant settings module (off by default): compares the SharePoint and OneDrive tenant settings with a recommended baseline and gives a finding for each setting that differs. Settings that Microsoft Graph does not give show "Not available (needs PowerShell)". It needs the permission SharePointTenantSettings.Read.All.
- Guests module (off by default; turn it on in Settings, Modules): every guest user with invite state, date added, last sign-in and groups, with findings for guests not signed in for 90 days, guests in 10 or more groups and invites not accepted after 30 days. It needs the permissions User.Read.All, GroupMember.Read.All and AuditLog.Read.All.
- `npm run probe:sites` tests 2 other sources of the site list on your tenant and prints only the status and the count of each.

### Changed
- The app always shows all data: the newest run holds every site and user ever read, each with its newest results and scan date. A new scan of a site updates that site only; the other sites keep their results. The run drop-down menu at the top right is gone.
- A site with activity since its last scan keeps its earlier findings until it is scanned again, marked "Scan due" (before: "Not scanned yet", with its findings gone).
- A run that stops or fails no longer shows fewer sites than the run before.
- Settings: each module switch is a full row with the module name on the left and the switch on the right; a click anywhere on the row turns it on or off. The Mode and Theme choices move with the arrow keys.
- After you choose a view in the side menu, the focus moves to the view title and the browser tab shows the view name.
- A button that is not available now does nothing when you click it (before: "Scan sites" in the scan panel could still start).
- Risk badges, table headings and rows, the sort arrows, the fact lists in the item panel and the Settings tabs follow the shared element rules (sizes, structure, screen reader text). An empty fact is read as "Not set".

## [0.3.11] - 2026-12-11

### Added
- Settings has a Modules tab with a switch per module (SharePoint, Licenses). The tool saves the choice in the settings file. A module that you turn on asks for its read permissions at the next sign-in.

### Changed
- The version in the Settings window is centred below the tabs.
- The side menu shows only the views of the modules that are on. A module that is off no longer shows empty tables that say "Nothing found".

## [0.3.10] - 2026-12-11

### Added
- The Settings window shows the version of the tool at the bottom left.

## [0.3.9] - 2026-12-11

### Fixed
- With Microsoft's public app, a site scan no longer tries each SharePoint request 5 times before it shows the part as not readable. The part shows as not readable at once, and the console no longer fills with the same message.

## [0.3.8] - 2026-12-11

### Fixed
- When the download of the site list as one file keeps failing (for example with 502), the tool now asks Microsoft for a new download address, up to 3 addresses, before it reads the list page by page.

## [0.3.7] - 2026-12-11

### Added
- The console window now shows each step of a collection, and each request that failed: its status, the address path and the try number. Tokens and page tokens are never shown.

### Fixed
- The list of all sites is now read as one file from Microsoft, so a collection or a site scan no longer stops with "503: The continuation cannot be processed currently". If that file fails, the tool reads the report page by page as before.
- An empty table of a run that stopped before the end, or is still running, no longer says "Nothing found in this run". It says that the run did not read everything, so an empty table does not read as safe.
- The "Scan sites" panel no longer says "nobody is signed in" while you are signed in. When a scan cannot start, it now says why: a collection is running, or another action has not ended.

## [0.3.6] - 2026-12-11

### Fixed
- A collection no longer stops with "503: The continuation cannot be processed currently. Retry this request." while it reads the SharePoint usage report (the list of all sites) or the active user report. Microsoft can refuse a page of a report for good; the tool now waits and reads the report again from its first page, at most two more times.
- The "Scan sites" panel shows its title and its Close button again: they were white on white.

## [0.3.5] - 2026-12-11

### Fixed
- Sign in no longer stays on "Signing in…" when you close or leave the Microsoft sign-in page. A "Cancel sign-in" button ends the wait, and the sign-in ends by itself after 5 minutes.
- The signed-in account name in the top bar is now readable (white on the bar).
- The collection's progress and errors now show on a line above the page, not in the top bar: the bar no longer grows, and the title and the buttons stay in place.
- A collection no longer stops with "500: The continuation cannot be processed currently" while Licenses reads the users. The list starts again with smaller pages; if Microsoft still refuses, the users are read without their last sign-in and a run note says why.

## [0.3.4] - 2026-12-11

### Added
- Licenses: the Licensed users view shows each user's end date ("Leaves on", from Entra ID) and whether the account comes from Active Directory. New findings: a license after the end date and an account still enabled after it (medium), and an end date within 30 days (low). If the end date cannot be read, the column shows "Not available"; if no licensed user has one, a run note says that the Active Directory end date is not synced to Entra ID by default.

### Fixed
- After an update the dashboard page stayed empty, and each start said "updated" from the first installed version again. The update left two files of the old version in place (the version file and the page itself), because they had the same size and date as the new ones. The update now replaces every file and checks each one after the copy. If you have this problem, run the install command from the README once, or start the tool twice after this release.

## [0.3.3] - 2026-12-11

### Changed
- Sign in always shows Microsoft's account picker, so you can choose your separate administrator account instead of the account the browser is already signed in with.

## [0.3.2] - 2026-12-11

### Added
- First start without setup: with no IDs in `settings.env`, the tool signs in with Microsoft's public app and takes the tenant from the sign-in. Parts it cannot read in SharePoint show as "Not readable" with the reason.
- Settings, App registration: shows which app the sign-in uses, finds the tenant's app registrations (a read) or takes a client ID, and saves it in the settings file on this computer.

### Changed
- Settings is now a window: drag it by its title bar, resize it from its corner (or with the arrow keys), choose a tab on the left, close it with X or Esc. The browser keeps its place and size.
- An empty ID in `settings.env` now means "not set" instead of stopping the tool with "Invalid setting"; the message for a wrong value names the settings file.
- A stopped run continues only for the tenant it belongs to.
- The target machine check (`validation/Check-TargetMachine.ps1`) also downloads the two installer files as the install command does, and logs what came back: status, type, size, and the title of a block page. An empty download makes the install command fail with "Cannot bind argument to parameter 'Command'".

### Fixed
- The install command no longer ends with the red error "Cannot bind argument to parameter 'Command' because it is an empty string" on machines where PowerShell runs the downloaded start file line by line. The install itself had already finished; the start file now has no empty last line.

## [0.3.1] - 2026-12-11

### Added
- Findings when a site's sensitivity label does not match the most sensitive label on its files: "Site label below its files' labels" (medium; also when the site has no label) and "Site label above its files' labels" (low). Labels are compared by their sensitivity value in Microsoft Purview.
- File labels view: a "Cannot take a label" column with the documents of other types per site (text files, archives, pictures and others).
- Site panel and site report: "Files that cannot take a label", with a count per file type. Open a type to see its newest files, each with its folder (a link) and the date of its last change. The 200 newest files per site are listed; set `M365GOV_OTHER_FILES_PER_SITE` for another number. The counts are always complete.
- The Start menu and desktop shortcuts "M365 Governance" show the app's shield icon. Each start puts the Start menu shortcut back when it is missing, also for an install from an earlier version.

### Changed
- File label counts and the finding "Many files without a sensitivity label" now count only the file types SharePoint can label: Word, Excel and PowerPoint files (old and new formats) and PDFs. Before, every document counted, so text files, archives and pictures made the unlabelled share too high.

## [0.3.0] - 2026-12-11

### Added
- Changes view (beside Findings): what is new, closed or not checked since the earlier finished run of the tenant. A finding counts as closed only when this run read its site in full; otherwise it shows as "Not checked". Each finding shows when it was first seen, in the Changes view and the site panel. The demo has an earlier run (24 Nov 2026) to compare with.
- The installer and each start try to install the newest Node.js 26 for this user only (no admin rights), from nodejs.org, checked against its checksums. When that fails, they say why and the tool runs on the Node already installed.

### Changed
- The tool runs on Node.js 24 or newer; before, it needed Node.js 26.

## [0.2.0] - 2026-12-11

### Added
- Licenses module (turn it on with `M365GOV_MODULES=sharepoint,licenses`): a Products view with licenses bought, assigned and unused per subscription, and a Licensed users view with account state, last use and last sign-in. Findings for unused licenses, expiring or suspended subscriptions, disabled or inactive users with a license, and guests with a license. Last sign-in needs Entra ID P1; without it the tool shows "Not available", not "never". The demo shows the module too.
- Licenses: products show their Microsoft name ("Microsoft 365 E3") with the code in its own column, from a copy of Microsoft's product list; `npm run skus` refreshes the copy and lists the products added, removed or renamed. Licenses sit in the navigation under "Microsoft 365", not beside SharePoint.
- Site report: "Download site report" in a site's panel saves one HTML file with the site's findings, sharing links and labels from the run, for the site owner. It holds no scripts and loads nothing, so it can go in the site's Site Pages library as a page. The tool never uploads it.
- Settings at the bottom of the side menu: Mode (System, Light, Dark; System follows your computer's setting) and Theme (Blue, the default, or Grey). The browser keeps the choice.
- The site report is always light, in the blue colours, whatever the reader's setting. Its counts per risk level say what they count ("High · 1 finding"), with more space between them.
- An app icon (a shield with a check mark on the blue gradient) in the browser tab.
- README: screenshots of the dashboard in light and dark mode and of the site report.
- The Sites table has a "Scanned" column: when each site was last scanned in detail. "(earlier run)" marks a site with no activity since, whose results this run kept from an earlier run. Open runs show it too.

### Fixed
- Site names in the tables no longer break in the middle of a word ("Engineeri / ng wiki").
- The Settings switches show which choice is on when the panel opens (the sliding background was empty).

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

