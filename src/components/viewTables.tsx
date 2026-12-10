// How each column format is shown. The views and their columns live in shared/registry.ts, so the
// server sorts, filters and exports by the same definitions. Total over ColumnFormat.
import type { ReactNode } from "react";
import type { Row } from "../../shared/rows";
import { MODULES, VIEW_DEFS, type ViewId } from "../../shared/registry";
import { SCANNED_EARLIER_KEY, type ColumnDef, type ColumnFormat } from "../../shared/viewDefs";
import { formatBytes, formatDate, formatDateTime, formatNumber, formatPercent } from "../lib/format";
import { NO_VALUE, READABILITY_WORD, SCANNED_EARLIER, SCANNED_EARLIER_HINT } from "../lib/wording";
import type { Column } from "./DataTable";
import { RiskBadge, UnreadableBadge } from "./RiskBadge";

const num = (v: unknown, f: (n: number) => string): string => (typeof v === "number" ? f(v) : NO_VALUE);

/** A scan time, with "(earlier run)" when this run kept the scan of an earlier one. */
function scanCell(v: Row["cells"][string], r: Row): ReactNode {
  if (typeof v !== "string") return READABILITY_WORD.pending;
  const time = formatDateTime(v);
  if (r.cells[SCANNED_EARLIER_KEY] !== 1) return time;
  return (
    <>
      {time} <span className="muted" title={SCANNED_EARLIER_HINT}>({SCANNED_EARLIER})</span>
    </>
  );
}

const RENDER: Record<ColumnFormat, (v: Row["cells"][string], r: Row) => ReactNode> = {
  risk: (_v, r) => <RiskBadge level={r.level} />,
  module: (_v, r) => MODULES[r.module].title,
  text: (v) => (v === null || v === undefined || v === "" ? NO_VALUE : String(v)),
  number: (v) => num(v, formatNumber),
  bytes: (v) => num(v, formatBytes),
  percent: (v) => num(v, (n) => formatPercent(n, 1)),
  date: (v) => formatDate(typeof v === "string" ? v : null),
  readability: (v) => (v === READABILITY_WORD.none ? <UnreadableBadge /> : (v ?? NO_VALUE)),
  scan: scanCell,
};

const NUMERIC: ReadonlySet<ColumnFormat> = new Set(["number", "bytes", "percent", "date", "scan"]);

function column(c: ColumnDef): Column {
  return { key: c.key, label: c.label, num: NUMERIC.has(c.format), opens: c.opens, render: (r) => RENDER[c.format](r.cells[c.key] ?? null, r) };
}

export const VIEW_COLUMNS: Record<ViewId, Column[]> = Object.fromEntries(
  Object.entries(VIEW_DEFS).map(([id, def]) => [id, def.columns.map(column)]),
) as Record<ViewId, Column[]>;
