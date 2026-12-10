# M365 Governance

A local reporting tool that shows a Microsoft 365 administrator who can reach what in
SharePoint, how it is shared and how it is labelled, for one tenant.

Status: planning. The features below are the v1 plan (`tasks/todo.md`); none is built yet.

## Quick start
```bash
npm install
npm run dev -- --port 5231
```

## Features (planned, v1)
- Site inventory: every site with owners, last activity, storage, site label and Teams link.
- Sharing links: "Anyone", organisation and specific-people links, with expiry dates.
- File labels: labelled and unlabelled files per site and library.
- Broad access: sites open to "Everyone", "Everyone except external users" or large groups.
- A risk level (high, medium, low) with its reason for each finding.
- Snapshots: each run is kept, so two runs can be compared.

## Configuration
Copy `.env.example` to `.env`. Every key has a working default; optional keys switch features
off instead of crashing. The tool needs one Entra ID app registration (public client) with
delegated, read-only Microsoft Graph permissions and admin consent. The permission list
follows after step 1 of the plan.

## Privacy
Tenant data stays on this machine, in `data/` (never committed). The tool calls only Microsoft
sign-in and Microsoft Graph, and only reads. The token cache is encrypted for the Windows user.

## Project layout
```
server/          Node server: sign-in, collectors, snapshot store, API (planned)
src/components   UI components
src/lib          pure logic + co-located *.test.ts
src/styles       tokens.css, base.css (split by purpose)
scripts/         smoke and tooling
```

## Tests
`npm test` runs Vitest over `src/**/*.test.ts`. Pure logic lives in `src/lib` so it can be tested without a DOM.

## Release
See `AGENTS.md` → Releasing.
