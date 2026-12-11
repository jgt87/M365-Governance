// How each column format is shown. The views and their columns live in shared/registry.ts, so the
// server sorts, filters and exports by the same definitions. Plain values are written by
// shared/cellText.ts, as in the site report; risk, readability and "earlier run" are drawn here.
import type { ReactNode } from "react";
import { CELL_TEXT, NUMERIC } from "../../shared/cellText";
import type { Row } from "../../shared/rows";
import { VIEW_DEFS, type ViewId } from "../../shared/registry";
import { SCANNED_EARLIER_KEY, type ColumnDef, type ColumnFormat } from "../../shared/viewDefs";
import { formatDateTime } from "../lib/format";
import { READABILITY_WORD, SCANNED_EARLIER, SCANNED_EARLIER_HINT } from "../lib/wording";
import type { Column } from "./DataTable";
import { RiskBadge, UnreadableBadge } from "./RiskBadge";

/** A scan time, with "(earlier run)" and its reason when this run kept the scan of an earlier one. */
function scanCell(v: Row["cells"][string], r: Row): ReactNode {
  if (typeof v !== "string" || r.cells[SCANNED_EARLIER_KEY] !== 1) return CELL_TEXT.scan(v, r);
  return (
    <>
      {formatDateTime(v)} <span className="muted" title={SCANNED_EARLIER_HINT}>({SCANNED_EARLIER})</span>
    </>
  );
}

const RENDER: Record<ColumnFormat, (v: Row["cells"][string], r: Row) => ReactNode> = {
  ...CELL_TEXT,
  risk: (_v, r) => <RiskBadge level={r.level} />,
  readability: (v, r) => (v === READABILITY_WORD.none ? <UnreadableBadge /> : CELL_TEXT.readability(v, r)),
  scan: scanCell,
};

function column(c: ColumnDef): Column {
  return { key: c.key, label: c.label, num: NUMERIC.has(c.format), opens: c.opens, render: (r) => RENDER[c.format](r.cells[c.key] ?? null, r) };
}

export const VIEW_COLUMNS: Record<ViewId, Column[]> = Object.fromEntries(
  Object.entries(VIEW_DEFS).map(([id, def]) => [id, def.columns.map(column)]),
) as Record<ViewId, Column[]>;
