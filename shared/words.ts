// Wording that the server (CSV export, rows) and the dashboard both show, for every module. One
// home per meaning; a module's own words live in its folder.
import type { Readability, RiskLevel } from "./model";

export const RISK_WORD: Record<RiskLevel, string> = { high: "High", medium: "Medium", low: "Low" };

export const READABILITY_WORD: Record<Readability, string> = { full: "Read", partial: "Partly read", none: "Not readable", pending: "Not scanned yet" };

export const NO_VALUE = "—";

/** Nouns counted in the interface ("20 findings"); formatCount adds the plural. */
export const NOUN = { finding: "finding", change: "change", readError: "read error", object: "object" } as const;

/** Between the values of a group tag: "Anyone · edit". */
export const TAG_JOIN = " · ";

/**
 * How a finding changed against the earlier run. "Not checked": the earlier run had it, and this
 * run did not read its item in full, so it may still be there; never counted as closed.
 */
export const CHANGE_WORD = { new: "New", closed: "Closed", unchecked: "Not checked" } as const;
export type Change = keyof typeof CHANGE_WORD;

/** Beside a scan time: the item had no activity since, so this run kept that scan. */
export const SCANNED_EARLIER = "earlier run";
