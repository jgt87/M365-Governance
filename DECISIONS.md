# Decisions

The settled decisions of this project, one entry each: what the operator decided, and every
deviation from a CommonShared rule. Append; never rewrite an entry. A change of mind is a new
entry that replaces the old one (set the old one's status to `replaced` and add `Replaced by`).
Elsewhere, cite the id (`/* design: D-001 */`, `ui-rules: D-001`, an `acceptRules` reason of
`"D-001"`, "(D-001)" after a line in DESIGN.md or AGENTS.md) instead of restating the decision.
Format and checks: CommonShared docs/09 §8, `templates/scripts/decisions.mjs`.

- **By:** `operator`, or `agent` for a call the operator has not confirmed yet.
- **Rule:** the shared rule it is about, as `<rule file id>:<slug>` (the audit's key) with
  `follows` or `deviates`, then in brackets the part of the line it is about when the line
  bundles several (`— deviates (table headers sticky)`); leave the line out when no shared
  rule covers it.
- **Intent** is the goal, worded so another solution could meet it; **Decision** is the
  solution chosen.

## D-001 Node/TS full stack in one package — active
- Date: 2026-12-10
- By: operator
- Intent: one language for collection and dashboard, run on one machine.
- Decision: a Node TypeScript server (`server/`) collects from Microsoft Graph and serves a React/Vite dashboard, both in one npm package.
- Revisit when: collection must run where Node cannot be installed.

## D-002 Delegated administrator sign-in — active
- Date: 2026-12-10
- By: operator
- Intent: read tenant data without a stored application secret or certificate.
- Decision: an administrator signs in interactively for each run (MSAL, delegated, read-only scopes). Coverage is limited to what that account can read.
- Revisit when: unattended runs or full per-site coverage are needed.
- Amended by: D-023 (the app the sign-in uses: Microsoft's public app when no app registration is set).

## D-003 Version 1 scope — active
- Date: 2026-12-10
- By: operator
- Intent: answer "who has access to what, how is it shared, is it classified" for SharePoint.
- Decision: v1 covers site inventory, sharing links, file sensitivity labels and broad-group access. OneDrive, Teams chats and remediation are out.
- Revisit when: v1 is verified on the tenant.

## D-004 Grey interface with a risk colour scale — active
- Date: 2026-12-10
- By: operator
- Intent: findings stand out by risk level; the interface itself stays quiet.
- Decision: grey chrome; red for high risk, amber for medium, neutral grey for low, each with an icon and a word.
- Revisit when: a second theme is added.

## D-005 Sites the account cannot read are marked, not hidden — active
- Date: 2026-12-10
- By: operator
- Intent: show the whole tenant even where per-site details cannot be read (D-002).
- Decision: the full site list and per-site link counts come from the SharePoint site usage report; per-site checks run where the account can read; other sites show "Not readable" in every view.
- Revisit when: D-002 changes.

## D-006 No write-capable scope and no call that changes tenant data — active
- Date: 2026-12-10
- By: operator (proposed by the agent, confirmed 2026-12-10)
- Intent: the tool can never change tenant data, even by a side effect.
- Decision: request only read scopes. Leave out three calls: `GET /sites/{id}/permissions` and delta with `deltashowsharingchanges` (both need Sites.FullControl.All), and `extractSensitivityLabels` (a POST that can update file metadata). File labels are counted with SharePoint search (managed property `InformationProtectionLabelId`, a read-only query).
- Revisit when: the label column proves incomplete in the live run (step 10).
- Amended by: D-012 (PowerShell `Get-` reads, for policies Graph does not show).

## D-007 Large tenants: delegated sign-in with two layers — active
- Date: 2026-12-10
- By: operator
- Intent: a tenant of 120,000 sites and millions of files gets a complete risk overview without broader access than the administrator has.
- Decision: keep delegated sign-in (D-002). The usage report scores every site; the detailed scan takes the highest-risk readable sites first, within a limit per run, and later runs scan again only sites with new activity. Runs are stored in SQLite, read through paged server queries, and continue after a stop. No app-only access and no Graph Data Connect.
- Revisit when: the share of "Not readable" sites in the live run is too high to act on.

## D-008 Install and automatic update from the private repo with the GitHub CLI — replaced
- Replaced by: D-013
- Date: 2026-12-10
- By: operator
- Intent: one command installs the tool, and each start takes the newest release, while the repo stays private.
- Decision: the installer and the updater download releases with `gh release download`; each machine signs in to `gh` once. The installer checks for Node 26 and stops with instructions when it is missing; the release does not ship Node.
- Revisit when: the repo becomes public, or a machine cannot run `gh`.

## D-009 Sign-in tokens in memory only — active
- Date: 2026-12-10
- By: operator
- Intent: no token for an administrator account is ever on disk, where a copied disk, profile, backup or malware running as the user could take it.
- Decision: MSAL keeps its token cache in the server's memory only; the tool writes no cache file and removes one an earlier version left in the data folder. The operator signs in at each start; during a run the access token is renewed in memory. A run stopped by a closed tool continues after a new sign-in ("Continue collection").
- Revisit when: signing in at each start blocks unattended runs.

## D-010 Run files encrypted for the Windows user with EFS — active
- Date: 2026-12-10
- By: operator (chose "encrypt each run file for the Windows user"; the agent chose EFS as the means)
- Intent: run files hold real names, e-mail addresses and links; a copied disk, profile, backup or a file moved off the machine must not be readable.
- Decision: at start the server encrypts the whole data folder and every file in it with Windows EFS (`cipher.exe /e`), whose keys DPAPI protects, then checks the Encrypted attribute of each item. SQLite works on the files as usual; its temporary data stays in memory, so nothing spills to `%TEMP%`. If encryption fails, the server does not start and says why. Not covered: malware running as the same Windows user, and CSV exports, which the browser saves where the operator chooses.
- Revisit when: a target machine has no EFS (Windows Home, or turned off by IT).

## D-011 Modules: one run reads the modules that are on — active
- Date: 2026-12-10
- By: operator (chose 1a build the structure now, 2a one run file, 3a scopes per enabled module; plan OneDrive, Teams, Exchange, Entra ID, Power Platform)
- Intent: new Microsoft 365 areas plug in without changing the SharePoint code, and the tool never asks for permissions it does not use.
- Decision: a module is a folder in `shared/modules/`, `server/modules/` and `src/modules/` plus one entry in each registry, total over `ModuleId`. `M365GOV_MODULES` lists the modules that are on; sign-in asks only for their read scopes (D-006). One run reads every module that is on into one run file (D-007); rows, errors and coverage carry the module. The findings view lists all modules.
- Revisit when: a module needs a sign-in other than the delegated one (D-002).

## D-012 Policy reads with PowerShell Get- commands, Graph read scopes first — active
- Date: 2026-12-10
- By: operator (chose 1a with 1b where available, order 2c then 2b then 2a, build after the install script and the design checks)
- Intent: read tenant policies and settings that only PowerShell shows, and store them in the run file, without any way to change the tenant.
- Decision: where a Microsoft Graph endpoint with a `.Read` scope gives the setting, the module uses it (D-006 holds there); which settings that covers is tested first. For the rest, the module runs PowerShell `Get-` commands from a fixed list in the code, never script text from a user, file or page; a rule test fails on any other command. PowerShell starts with an argument list and no shell, and gets the signed-in token on standard input. The PowerShell permissions of Exchange Online and Purview are wider than read: this decision accepts them for the PowerShell part only, and the README advises a view-only administrator role. Order: SharePoint tenant settings, then Teams policies, then Exchange Online and Purview policies.
- Revisit when: Microsoft offers a read-only permission for these PowerShell modules, or a target machine cannot install them.

## D-013 Public repo; install and update from public releases — active
- Date: 2026-12-10
- By: operator ("make the repo public and use the same install method")
- Intent: one command installs the tool, and each start takes the newest release, the same way as the operator's other Windows tools, with no GitHub sign-in on the target machine.
- Decision: the repo is public. A one-line bootstrap (`install.ps1`, `irm | iex`) downloads `tools/install-main.ps1`, which checks Node 26 and Full Language mode, downloads the latest release zip, checks it against `SHA256SUMS` and mirrors it into `%LOCALAPPDATA%\Programs\M365 Governance`. Data and settings live in `%LOCALAPPDATA%\M365 Governance`, outside the mirrored folder. The package is the server bundled into one `server.mjs` with `dist/`; it needs Node, not `node_modules`. Node is not shipped. Supersedes D-008.
- Revisit when: a target machine blocks raw.githubusercontent.com or GitHub release downloads.

## D-014 One row per site in Findings, Sharing links and Broad access — active
- Date: 2026-12-10
- By: operator ("Keep one row for the overall site and show each applicable tag on that row"; 1a, 2a)
- Intent: a site with many links or folders fills one row, not many, and its details open on request.
- Decision: these views show one row per item (site) with its top risk, name, a tag per kind of row with its count, and the number of rows; a row expands to the item's own rows, with the table's filter and sort. The stored rows do not change: the server groups them per query. The CSV export keeps one line per row.
- Revisit when: a view needs a grouping other than per item.

## D-015 Scope after v1: governance features and a Licenses module — active
- Date: 2026-12-11
- By: operator ("1b": all 8 features and Licenses)
- Intent: cover what governance products offer that a read-only tool can do: change over time, tenant settings, exposure, guests, groups and Teams, permissions, storage and licenses.
- Decision: build compare runs, the SharePoint tenant settings baseline, an exposure score with Copilot readiness, guests, groups and Teams, a permissions view (broken inheritance, access per user), storage with inactive and archived sites and a cost estimate, an action list, and a Licenses module (Entra ID). Each new read uses a read scope only (D-006). Order and details: `tasks/todo.md`. Amends D-003.
- Revisit when: a feature needs a scope that can write.

## D-016 Fix actions: an action list and a generated PowerShell script the tool never runs — active
- Date: 2026-12-11
- By: operator ("2b")
- Intent: the administrator gets the fix for each finding ready to review and run, while the tool itself still never changes the tenant (D-006).
- Decision: the dashboard exports an action list (CSV) and a PowerShell script built from the selected findings. The tool only writes the script as text for download; it never runs it, holds no write scope and sends no write call. The operator reads the script and runs it with their own sign-in. Script safety details: `tasks/todo.md`. Amends D-003 ("remediation out").
- Revisit when: the operator wants the tool to apply fixes itself (that would replace D-006).

## D-017 Blue palette by default, grey as a choice; light, dark or the computer's mode — active
- Date: 2026-12-11
- By: operator
- Intent: the dashboard looks like the other tools built on the shared kit, and each user picks the mode and palette that suit them.
- Decision: the kit's blue tokens are the default palette and its neutral grey tokens a choice; Settings at the bottom of the side menu choose Mode (System, the default, follows the computer; Light; Dark) and Theme (Blue, Grey), kept in the browser. The site report is always light and blue. The risk colour scale of D-004 is unchanged in both palettes. Amends D-004 ("grey chrome").
- Revisit when: a palette is added or the risk colours change.

## D-018 Node 24 or newer; the installer and the updater try Node 26 for the user — active
- Date: 2026-12-11
- By: operator ("1a", then: install Node 26 through the script if possible, else go on with Node 24)
- Intent: the tool installs on a target machine that has only Node 24, and moves to Node 26 without admin rights when it can.
- Decision: the server runs on Node 24 or newer (bundle target `node24`; CI tests Node 24 and 26). The installer and the updater try to put the newest Node 26 in `%LOCALAPPDATA%\M365 Governance\node`, for this user only, from nodejs.org, checked against its `SHASUMS256.txt`; the start file uses it when it is there. When the download or the check fails, they say why and go on with the Node 24 or newer on PATH; with neither, the installer stops. A Node 26 on PATH is used as it is. Amends D-013 ("Node is not shipped; the installer checks for Node 26").
- Revisit when: Node 24 leaves maintenance (April 2028), or the tool needs a Node 26 feature.

## D-019 Changes since the earlier run: "closed" only for an item read in full — active
- Date: 2026-12-11
- By: operator ("yes" to "3a confirm D-019")
- Intent: compare runs (D-015) never reports a risk as gone when the run could not see it (the "not readable" invariant).
- Decision: one Changes view for every module, beside Findings. It compares a finished run with the newest finished run of the same tenant before it: New (not in the earlier run), Closed (gone, and this run read its item in full), Not checked (gone, but the item was not read in full; kept for the next comparison). Each finding has "first seen": the earliest run in an unbroken line of runs that had it (or could not check it), shown in the Changes view and the item panel.
- Revisit when: the operator wants a Changes view per module, or a comparison with a run they pick.

## D-020 The site label matches the most sensitive file label — active
- Date: 2026-12-11
- By: operator (the rule: "the label of the site should match with the highest applied sensitivity label of the content, a mismatch there should also result in a finding"; the levels: "2a")
- Intent: a site's label sets its sharing and access settings, so it must cover the most sensitive file in it.
- Decision: "highest" is Graph's `sensitivity` value of the label (higher is more sensitive; `InformationProtectionPolicy.Read`, already asked). The most sensitive label is taken over the files SharePoint search counts (only complete counts). Site label below it, or no site label: "Site label below its files' labels", medium. Site label above it: "Site label above its files' labels", low. No finding when either value is unknown, so older runs and labels without a value stay silent.
- Revisit when: the operator wants other levels, or wants the label policy's priority order in place of the sensitivity value.

## D-021 File labels are counted over the file types SharePoint can label — active
- Date: 2026-12-11
- By: operator ("1b": count only the file types that take a label, and show the other files per site)
- Intent: "Many files without a sensitivity label" counts only files that could have one; text files, archives and pictures do not make it.
- Decision: the label query of each site keeps to the extensions in `LABEL_FILE_TYPES` (shared SharePoint model): the Office types whose label SharePoint reads on upload, and PDF, as Microsoft Learn lists them. A second search query counts all documents; the difference is "Cannot take a label" in the File labels view (empty when that query fails). MP4 is left out: a tenant turns it on, and a read-only run cannot see that setting. Runs before this count all documents as files.
- Revisit when: Microsoft adds file types, or the operator wants MP4 counted.

## D-022 Files that cannot take a label: counts per type, the newest files listed — active
- Date: 2026-12-11
- By: operator ("a to all": site panel and site report; 200 newest files per site, a setting; name, folder link, last change; commit first)
- Intent: the site owner sees which documents can never carry a label, per file type, and can open each type to find them.
- Decision: the all-documents query of D-021 also counts per extension (refiner `FileExtension(filter=600/0/*)`). A third search query, run only when the site has such files, reads the newest of them (`sortlist=LastModifiedTime:descending`, pages of 500) up to `M365GOV_OTHER_FILES_PER_SITE` (default 200, 0 lists none); the counts stay complete. Per file the run keeps its name, address and last change, not who changed it. Modules give such groups through `ModuleDef.sections`; the item panel shows them as kit accordions and the item report as `<details>`, which need no script; folder links are https only.
- Revisit when: the operator wants the files in a view of their own (sortable, CSV), more details per file, or a different limit.

## D-023 First start without setup: Microsoft's public app; own app registration from Settings — active
- Date: 2026-12-11
- By: operator ("1c": no own app registration needed, connect one from the app's settings later; "2b": the install fix ships with it)
- Intent: the tool starts and signs in with nothing typed: no IDs to look up before the first run.
- Decision: with no `M365GOV_CLIENT_ID`, MSAL uses Microsoft's public app "Microsoft Graph Command Line Tools" (`14d82eec-204b-4c2f-b7e8-296a70dab67e`) with the `organizations` authority, and the run's tenant is the signed-in account's. An empty ID in the settings file means "not set". The public app may not get a SharePoint token: after the first refusal the sign-in stops asking, and each SharePoint step of a site fails with the reason "connect an own app registration", so the site shows as partly read, never as "no findings". Settings, App registration lists the tenant's app registrations (GET `/applications`, `Application.Read.All`, asked at that click only) or takes a pasted client ID; the server writes both IDs to the settings file on this computer (the old file kept as `.bak`), never to the tenant, and signs in again. A stopped run continues only for the signed-in tenant.
- Revisit when: a live sign-in shows what the public app can read in SharePoint, or the tenant blocks the public app.

## D-024 Licenses: the account end date from Entra ID — active
- Date: 2026-12-11
- By: operator (asked to see the AD end date in the license dashboard; "yes, plan this"; levels "2a")
- Intent: a license or an account that outlives the person's end date is visible, and an end date soon gives time to take the license back.
- Decision: the Licenses collector reads `employeeLeaveDateTime` in a separate GET (`User-LifeCycleInfo.Read.All`; the account also needs Lifecycle Workflows Administrator or Global Reader) and `onPremisesSyncEnabled`. A 403 makes the end date "Not available" for every user, never "Not set". Findings: license after the end date (medium), account enabled after the end date (medium), end date within 30 days (low, `LIMITS.leavingDays`). A disabled account past its end date gets only "License after the end date", not also "Disabled account with a license". A run note says when no licensed user has an end date: Entra Connect does not sync the AD `accountExpires`, and fills `employeeLeaveDateTime` only when IT maps an AD attribute to it.
- Revisit when: the tenant maps the AD end date to another attribute, or the operator wants other levels or another window.

## D-025 One current view: every run starts from the run before — active
- Date: 2026-12-11
- By: operator ("Get rid of the drop-down menu on the top right … always the most recent for the same content … always append + update"; plan "1a")
- Intent: the app shows every item ever read, each with its newest results; a new scan of an item updates it, closes findings it no longer has and adds new ones, and never removes items it did not read.
- Decision: amends D-007. A new run first copies every item of the run before it (with its own scan date, marked as kept until the run lists or scans it); a run that stops or fails keeps that copy. A site with activity since its scan keeps its earlier findings, marked "Scan due", until the scan replaces them. An item that is no longer listed stays, counted in the banner as "not in the latest list"; it is never removed. The app shows the newest run only (no run picker); older run files stay on disk as history for the Changes view. A run copies only the modules it reads.
- Revisit when: items that are gone from the tenant pile up, or a module that was off should keep its earlier items in the newest run.

## D-026 PowerShell signs in by itself, in its own visible window — active
- Date: 2026-12-11
- By: operator (asked 2026-12-11: "1", a visible PowerShell window with Microsoft's sign-in; "1b": build PowerShell steps 1 to 9; "1a": the process shares the server's window)
- Intent: the PowerShell reads use a separate administrator account that the operator picks in Microsoft's own sign-in, and the dashboard's token never leaves the server.
- Decision: amends D-012. The server starts one Windows PowerShell 5.1 process (argument list, no shell, `-ExecutionPolicy Bypass` for that process only, because the shipped host script is not signed) that stays open while the tool runs. It shares the server's console window, because a child with its own console cannot keep its input and output piped to the server; Microsoft's sign-in opens its own window, where the operator picks the account. "Connect PowerShell" in the dashboard makes it run the module's own `Connect-` command; the session lives in that process only, and a module that keeps a token file is left out (D-009). The process runs only commands from a fixed allow-list in the code: `Connect-*` and `Disconnect-*` of the listed modules and named `Get-*` commands with fixed parameters; a rule test fails on any other verb. Output comes back as JSON, checked with a schema. Without a session a run goes on, and each PowerShell fact shows "Not readable: PowerShell not connected", never "no finding". The dashboard's token is not given to PowerShell (the "token on stdin" part of D-012 no longer holds).
- Revisit when: Microsoft offers a read-only PowerShell permission, or a module cannot sign in without a token file.

## D-027 The tenant is set in Settings, and a switch shows only that tenant's data — active
- Date: 2026-12-12
- By: operator (asked 2026-12-12: enter the tenant name and tenant ID in the app and save them in its configuration file, reused wherever they apply, no space before or after a value; "1a": the tenant name is the <name> of <name>.onmicrosoft.com; "2a": a different tenant ID signs out, clears what the app shows of the tenant it leaves, and keeps that tenant's data on disk for a switch back)
- Intent: one place to say which tenant the tool works for, and no data of one tenant on screen while the operator works for another.
- Decision: Settings, Tenant writes `M365GOV_TENANT_NAME` and `M365GOV_TENANT_ID` to the settings file (lower case). Both fields and the server refuse a value with a space before or after (anchored patterns, never trimmed). The tenant ID sets the sign-in authority and Microsoft Teams PowerShell's `-TenantId`; the tenant name gives the SharePoint admin address for PowerShell, so SharePoint PowerShell no longer needs the dashboard sign-in first. Saving a different tenant ID signs out, ends every PowerShell session, forgets the SharePoint host and loads the page again. The run list and every run route show only runs of the current tenant (the set ID, else the signed-in tenant; every run when neither is known); run files of other tenants stay on disk and show again after a switch back.
- Revisit when: the tool works for more than one tenant at a time.
