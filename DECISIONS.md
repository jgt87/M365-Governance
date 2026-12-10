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
