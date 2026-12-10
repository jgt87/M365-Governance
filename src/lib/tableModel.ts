// Table rows for each view, plus filter and sort. Pure: snapshot and findings in, rows out.
import type { Snapshot, Site } from "../../shared/model";
import { RULES, siteLevel, type Finding, type RiskLevel } from "../../shared/riskModel";
import { PRINCIPAL_WORD, READABILITY_WORD, RISK_WORD, SCOPE_WORD } from "./wording";

/** A cell: what is shown, and the raw value it sorts by. */
export type SortValue = string | number | null;

export interface Row {
  key: string;
  siteId: string;
  level: RiskLevel | null;
  cells: Record<string, SortValue>;
}

const LEVEL_RANK: Record<RiskLevel, number> = { high: 3, medium: 2, low: 1 };
export const levelRank = (l: RiskLevel | null) => (l ? LEVEL_RANK[l] : 0);

function siteTitles(snap: Snapshot): Map<string, string> {
  return new Map(snap.sites.map((s) => [s.id, s.title]));
}

export function findingRows(snap: Snapshot, findings: Finding[]): Row[] {
  const titles = siteTitles(snap);
  return findings.map((f) => ({
    key: f.id,
    siteId: f.siteId,
    level: f.level,
    cells: { risk: levelRank(f.level), finding: RULES[f.kind].title, site: titles.get(f.siteId) ?? f.siteId, target: f.target || null, count: f.count },
  }));
}

function siteCells(s: Site, findings: Finding[]): Record<string, SortValue> {
  return {
    risk: levelRank(siteLevel(findings, s.id)),
    site: s.title,
    owners: s.owners.map((o) => o.name).join(", ") || null,
    label: s.label?.name ?? null,
    lastActivity: s.lastActivity,
    storage: s.storageBytes,
    anyone: s.reportLinks?.anonymous ?? null,
    organisation: s.reportLinks?.organization ?? null,
    read: READABILITY_WORD[s.readability],
  };
}

export function siteRows(snap: Snapshot, findings: Finding[]): Row[] {
  return snap.sites.map((s) => ({ key: s.id, siteId: s.id, level: siteLevel(findings, s.id), cells: siteCells(s, findings) }));
}

export function linkRows(snap: Snapshot, findings: Finding[]): Row[] {
  const titles = siteTitles(snap);
  const levels = new Map(findings.map((f) => [f.id, f.level]));
  return snap.links.map((l) => {
    const level = levels.get(`anyoneEditLink:${l.siteId}:${l.id}`) ?? levels.get(`anyoneLink:${l.siteId}:${l.id}`) ?? levels.get(`orgLinkNoExpiry:${l.siteId}:${l.id}`) ?? null;
    return {
      key: `${l.siteId}:${l.id}`,
      siteId: l.siteId,
      level,
      cells: { risk: levelRank(level), item: l.itemPath, site: titles.get(l.siteId) ?? l.siteId, scope: SCOPE_WORD[l.scope], type: l.type, expires: l.expires },
    };
  });
}

export function accessRows(snap: Snapshot, findings: Finding[]): Row[] {
  const titles = siteTitles(snap);
  const byId = new Map(findings.map((f) => [f.id, f.level]));
  return snap.broad.map((g) => {
    const level = byId.get(`${g.principal}:${g.siteId}:${g.path}:${g.principalName}`) ?? null;
    return {
      key: `${g.siteId}:${g.principal}:${g.path}:${g.principalName}`,
      siteId: g.siteId,
      level,
      cells: { risk: levelRank(level), site: titles.get(g.siteId) ?? g.siteId, who: g.principalName, kind: PRINCIPAL_WORD[g.principal], members: g.memberCount, role: g.role },
    };
  });
}

export function labelRows(snap: Snapshot, findings: Finding[]): Row[] {
  const titles = siteTitles(snap);
  const levels = new Map(findings.map((f) => [f.id, f.level]));
  return snap.labels.map((l) => {
    const level = levels.get(`unlabelledFiles:${l.siteId}:${l.driveId}`) ?? null;
    const top = Object.entries(l.byLabel).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k).join(", ");
    return {
      key: `${l.siteId}:${l.driveId}`,
      siteId: l.siteId,
      level,
      cells: { risk: levelRank(level), site: titles.get(l.siteId) ?? l.siteId, files: l.files, unlabelled: l.files - l.labelled, labelledShare: l.files ? l.labelled / l.files : null, topLabels: top || null },
    };
  });
}

/** Rows where any cell contains the text (case-insensitive), and whose level is in `levels`. */
export function filterRows(rows: Row[], text: string, levels: RiskLevel[] | null = null): Row[] {
  const q = text.trim().toLowerCase();
  return rows.filter((r) => {
    if (levels && (!r.level || !levels.includes(r.level))) return false;
    if (!q) return true;
    return Object.values(r.cells).some((v) => v !== null && String(v).toLowerCase().includes(q));
  });
}

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export type SortDir = "asc" | "desc";

function compareValues(x: SortValue, y: SortValue): number {
  return typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
}

/** Sorts by the raw value; empty values always go last. Stable for equal values. */
export function sortRows(rows: Row[], key: string, dir: SortDir): Row[] {
  const sign = dir === "asc" ? 1 : -1;
  const value = (r: Row) => r.cells[key] ?? null;
  const filled = rows.filter((r) => value(r) !== null);
  const empty = rows.filter((r) => value(r) === null);
  // Array.prototype.sort is stable, so equal values keep their order.
  return [...filled.sort((a, b) => compareValues(value(a), value(b)) * sign), ...empty];
}

export { RISK_WORD };
