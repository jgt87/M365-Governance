# M365 Governance

A local reporting tool that shows a Microsoft 365 administrator who can reach what in
SharePoint, how it is shared and how it is labelled, for one tenant.

Status: v1 built and checked on invented demo data; not yet run against a live tenant.

## Quick start
```bash
npm install
npm run build
npm run demo          # invented tenant, no sign-in: http://127.0.0.1:5230
npm run serve         # live: needs .env with the app registration (see Configuration)
```
Development: run `npm run serve` (or `npm run demo`) and `npm run dev` side by side; Vite on
port 5231 sends `/api` to the server on port 5230.

## Features
- Site inventory: every site from the usage report, with owners, last activity, storage, site label and Teams link.
- Sharing links: "Anyone", organisation and specific-people links, with expiry dates.
- File labels: labelled and unlabelled files per site, counted by SharePoint search.
- Broad access: sites open to "Everyone", "Everyone except external users" or large groups.
- A risk level (high, medium, low) with its reason for each finding.
- Snapshots: each run is kept in `data/snapshots/`; pick one in the header.
- Filters, sorting, a site detail panel and CSV export in every view.

## Commands
| Command | What it does |
|---|---|
| `npm run serve` | Server on 127.0.0.1:5230 with sign-in and collection |
| `npm run demo` | Same server with the invented demo tenant |
| `npm run dev` | Vite dev server on port 5231 |
| `npm run icons` | Rebuilds `src/styles/kit/kit-icons.js` from the icons the code uses |
| `npm test` · `npm run lint` · `npm run build` · `npm run smoke` | Checks |

## Configuration
Copy `.env.example` to `.env`. Every key has a working default; optional keys switch features
off instead of crashing. The tool needs one Entra ID app registration (public client) with
delegated, read-only permissions and admin consent:

| API | Permission | Used for |
|---|---|---|
| Microsoft Graph | Reports.Read.All | All sites from the SharePoint site usage report (beta, JSON) |
| Microsoft Graph | ReportSettings.Read.All | Warn when the report hides site names |
| Microsoft Graph | Sites.Read.All | Site details, libraries, label column |
| Microsoft Graph | Files.Read.All | Shared items and their links |
| Microsoft Graph | GroupMember.Read.All | Site label of group sites, Teams link, group sizes |
| Microsoft Graph | InformationProtectionPolicy.Read | Label names |
| SharePoint | AllSites.Read | Role assignments ("Everyone", large groups) |

The account must hold the SharePoint Administrator or Reports Reader role. Delegated access
shows only what this account can open: other sites appear as "Not readable" (D-005). The tool
asks for no permission that can write (D-006).

## Privacy
Tenant data stays on this machine, in `data/` (never committed). The tool calls only Microsoft
sign-in and Microsoft Graph, and only reads. The token cache is encrypted for the Windows user.

## Project layout
```
server/          Node server: sign-in, collectors, snapshot store, API
shared/          snapshot model, risk model, demo snapshot (used by server and UI)
src/components   UI components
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
