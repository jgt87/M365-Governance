// The coverage sentence of a run: what was read, and what was not (D-005). Pure.
import type { Coverage } from "../../shared/model";
import { formatCount, formatNumber } from "./format";
import { NOUN } from "./wording";

/** `noun`: what one item of the module is ("site"). */
export function coverageText(c: Coverage, noun: string): string {
  const n = formatNumber;
  const parts = [`${n(c.full)} read in full`];
  if (c.partial) parts.push(`${n(c.partial)} partly`);
  if (c.none) parts.push(`${n(c.none)} not readable`);
  if (c.pending) parts.push(`${n(c.pending)} with a scan due`);
  let s = `${formatCount(c.total, noun)}: ${parts.join(", ")}.`;
  if (c.none + c.pending) s += ` What is not read is unknown; this does not mean it is safe.`;
  if (c.earlier) s += ` ${n(c.earlier)} show the results of an earlier scan (see Scanned).`;
  if (c.carried) s += ` ${n(c.carried)} are not in the latest list and are kept from an earlier run.`;
  if (c.errors) s += ` ${formatCount(c.errors, NOUN.readError)} recorded.`;
  return s;
}

/** True when part of the tenant was not read in full: the banner then warns. */
export const hasGaps = (c: Coverage): boolean => c.none + c.partial + c.pending > 0;
