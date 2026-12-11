// SharePoint module rows for one site bundle, per view. Pure.
import type { Finding } from "../../findings";
import type { RiskLevel } from "../../model";
import { makeRow, topLevel, type Row, type SortValue } from "../../rows";
import { READABILITY_WORD } from "../../words";
import { exposureCells } from "./exposure";
import type { SiteBundle } from "./model";
import { findingsForBundle, grantFinding, labelFinding, linkFinding } from "./rules";
import { STORAGE_KEY, storageCells, storageLevel } from "./storage";
import type { SpViewKey } from "./views";
import { PRINCIPAL_WORD, SCOPE_WORD } from "./words";

const row = (key: string, siteId: string, level: RiskLevel | null, cells: Record<string, SortValue>): Row => makeRow("sharepoint", key, siteId, level, cells);

function siteRow(b: SiteBundle, findings: Finding[]): Row {
  const s = b.site;
  return row(s.id, s.id, topLevel(findings), {
    ...exposureCells(s.readability, findings),
    site: s.title,
    owners: s.owners.map((o) => o.name).join(", ") || null,
    label: s.label?.name ?? null,
    lastActivity: s.lastActivity,
    [STORAGE_KEY]: s.storageBytes,
    anyone: s.reportLinks?.anonymous ?? null,
    organisation: s.reportLinks?.organization ?? null,
    read: READABILITY_WORD[s.readability],
  });
}

function topLabels(byLabel: Record<string, number>): string | null {
  const top = Object.entries(byLabel).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k);
  return top.join(", ") || null;
}

/** The rows of one site in this module's views, and its findings. */
export function rowsForBundle(b: SiteBundle, now: number): { findings: Finding[]; rows: Record<SpViewKey, Row[]> } {
  const title = b.site.title;
  const findings = findingsForBundle(b, now);
  const rows: Record<SpViewKey, Row[]> = {
    sites: [siteRow(b, findings)],
    links: b.links.map((l) => row(`${l.siteId}:${l.id}`, l.siteId, linkFinding(l)?.level ?? null, { item: l.itemPath, site: title, scope: SCOPE_WORD[l.scope], type: l.type, expires: l.expires })),
    access: b.broad.map((g) =>
      row(`${g.siteId}:${g.principal}:${g.path}:${g.principalName}`, g.siteId, grantFinding(g)?.level ?? null, {
        site: title, who: g.principalName, kind: PRINCIPAL_WORD[g.principal], members: g.memberCount, role: g.role,
      }),
    ),
    labels: b.labels.map((l) =>
      row(`${l.siteId}:${l.driveId}`, l.siteId, labelFinding(l)?.level ?? null, {
        site: title, files: l.files, unlabelled: l.files - l.labelled, labelledShare: l.files ? l.labelled / l.files : null, topLabels: topLabels(l.byLabel),
        otherFiles: l.otherFiles ?? null,
      }),
    ),
    storage: [row(b.site.id, b.site.id, storageLevel(b.site, now), storageCells(b.site, now))],
  };
  return { findings, rows };
}
