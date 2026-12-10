# Changelog

All notable changes to M365 Governance. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versions follow [SemVer](https://semver.org/).

## [Unreleased]

### Added
- Project scaffold (web-react: React 19 + TypeScript + Vite + Tailwind v4 web app) with tests, CI and release script.
- Local server on 127.0.0.1:5230 that serves the dashboard and a read-only JSON API; requests from other sites are refused.
- Sign-in as a tenant administrator in the system browser; the sign-in is kept encrypted for the Windows user.
- Collection run: reads all sites from the SharePoint usage report, then per readable site the owners, sharing links, broad access ("Everyone", "Everyone except external users", large groups) and file label counts. Each run is kept as a snapshot in `data/`.
- Sites the account cannot read are listed as "Not readable", with the link counts the usage report gives.
- Risk level (high, medium, low) with its reason for each finding.
- Dashboard with Findings, Sites, Sharing links, Broad access and File labels views, filters, sorting, a site detail panel and CSV export.
- Demo mode (`npm run demo`) with an invented tenant, so the dashboard works without sign-in.
