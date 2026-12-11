// Table rows: what the server stores, filters, sorts and pages, and the dashboard renders. Each
// module builds the rows of its own views; the findings view is built here for every module.
import { findingKey, type Finding, type RiskRule } from "./findings";
import type { ModuleId, RiskLevel } from "./model";
import { RISK_KEY } from "./viewDefs";

/** A cell's raw value: what the server sorts by and the dashboard formats. */
export type SortValue = string | number | null;

export interface Row {
  key: string;
  module: ModuleId;
  /** The item (site, team, mailbox …) the row belongs to: it opens the item panel. */
  itemId: string;
  level: RiskLevel | null;
  cells: Record<string, SortValue>;
}

const LEVEL_RANK: Record<RiskLevel, number> = { high: 3, medium: 2, low: 1 };
export const levelRank = (l: RiskLevel | null): number => (l ? LEVEL_RANK[l] : 0);
const RANK_LEVEL: Record<number, RiskLevel | null> = { 3: "high", 2: "medium", 1: "low", 0: null };
export const rankLevel = (rank: number): RiskLevel | null => RANK_LEVEL[rank] ?? null;

/** A row; its risk cell is the level's rank, so it sorts like any number. */
export const makeRow = (module: ModuleId, key: string, itemId: string, level: RiskLevel | null, cells: Record<string, SortValue>): Row => ({
  key, module, itemId, level, cells: { [RISK_KEY]: levelRank(level), ...cells },
});

/** The highest level among findings, or null. */
export function topLevel(findings: Finding[]): RiskLevel | null {
  return findings.reduce<RiskLevel | null>((best, f) => (levelRank(f.level) > levelRank(best) ? f.level : best), null);
}

/** The findings view's rows for one item; the same columns for every module. */
export function findingRows(module: ModuleId, findings: Finding[], itemTitle: string, rules: Record<string, RiskRule>): Row[] {
  return findings.map((f) => makeRow(module, findingKey(module, f.id), f.itemId, f.level, { finding: rules[f.kind]?.title ?? f.kind, item: itemTitle, target: f.target || null, count: f.count }));
}

/** The text a row is found by: every cell, lower case. */
export function searchText(r: Row): string {
  return Object.entries(r.cells)
    .filter(([k, v]) => k !== RISK_KEY && v !== null)
    .map(([, v]) => String(v))
    .join(" ")
    .toLowerCase();
}
