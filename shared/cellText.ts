// A table cell as plain text, per column format (total over ColumnFormat): the dashboard's plain
// columns and the site report write a value the same way. The dashboard draws risk and
// readability as badges itself (src/components/viewTables.tsx).
import { formatBytes, formatDate, formatDateTime, formatNumber, formatPercent } from "./format";
import { MODULES } from "./registry";
import type { Row } from "./rows";
import { SCANNED_EARLIER_KEY, type ColumnFormat } from "./viewDefs";
import { NO_VALUE, READABILITY_WORD, RISK_WORD, SCANNED_EARLIER } from "./words";

type Cell = Row["cells"][string];

const num = (v: Cell, f: (n: number) => string): string => (typeof v === "number" ? f(v) : NO_VALUE);

/** A scan time, with "(earlier run)" when the run kept the scan of an earlier one. */
export function scanText(v: Cell, r: Row): string {
  if (typeof v !== "string") return READABILITY_WORD.pending;
  return r.cells[SCANNED_EARLIER_KEY] === 1 ? `${formatDateTime(v)} (${SCANNED_EARLIER})` : formatDateTime(v);
}

/** Formats shown right-aligned, as numbers are (the dashboard and the item report). */
export const NUMERIC: ReadonlySet<ColumnFormat> = new Set(["number", "bytes", "percent", "date", "scan"]);

export const CELL_TEXT: Record<ColumnFormat, (v: Cell, r: Row) => string> = {
  risk: (_v, r) => (r.level ? RISK_WORD[r.level] : NO_VALUE),
  module: (_v, r) => MODULES[r.module].title,
  text: (v) => (v === null || v === undefined || v === "" ? NO_VALUE : String(v)),
  // A text in a number column ("Not scored: not readable") is shown as it is, as for dates.
  number: (v) => (typeof v === "string" ? v : num(v, formatNumber)),
  bytes: (v) => (typeof v === "string" ? v : num(v, formatBytes)),
  percent: (v) => num(v, (n) => formatPercent(n, 1)),
  // A text that is not a date ("Not available") is shown as it is: unknown must not read as empty.
  date: (v) => (typeof v === "string" && Number.isNaN(Date.parse(v)) ? v : formatDate(typeof v === "string" ? v : null)),
  readability: (v) => (v === null || v === undefined ? NO_VALUE : String(v)),
  scan: scanText,
};
