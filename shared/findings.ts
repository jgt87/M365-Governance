// What every module's risk rules produce. Pure, no I/O.
import type { ModuleId, RiskLevel } from "./model";

export interface RiskRule {
  level: RiskLevel;
  title: string;
  why: string;
}

export interface Finding {
  /** Unique within its module: `${kind}:${itemId}:${key}`. */
  id: string;
  /** A key of the module's rule table. */
  kind: string;
  level: RiskLevel;
  itemId: string;
  target: string;
  count: number;
}

/** A finding as the API sends it for one item: with its module, and when it was first seen (null: not compared yet). */
export interface ItemFinding extends Finding {
  module: ModuleId;
  firstSeen: string | null;
}

/** A finding's key across runs and in the findings and changes views: the module and its id. */
export const findingKey = (module: ModuleId, id: string): string => `${module}:${id}`;

/** One day in milliseconds: rules count days since a date. */
export const DAY_MS = 86_400_000;

const LEVEL_ORDER: Record<RiskLevel, number> = { high: 0, medium: 1, low: 2 };

export function sortByRisk<F extends Finding>(findings: F[]): F[] {
  return [...findings].sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.id.localeCompare(b.id));
}

export function countByLevel(findings: Finding[]): Record<RiskLevel, number> {
  const c: Record<RiskLevel, number> = { high: 0, medium: 0, low: 0 };
  for (const f of findings) c[f.level] += 1;
  return c;
}

/** A fingerprint of a rule table and its limits: stored rows built under other rules are built again. */
export function rulesVersion(rules: Record<string, RiskRule>, limits: object): string {
  return JSON.stringify({ rules, limits }).length + ":" + Object.keys(rules).join(",");
}
