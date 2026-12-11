// The rows of one opened group: the view's own columns without the item's name, loaded from the
// server with the table's filter and sort, a page at a time ("Show more").
import { useEffect, useRef, useState } from "react";
import type { GroupRow } from "../../shared/model";
import type { Row } from "../../shared/rows";
import { isColumn, VIEW_DEFS } from "../../shared/registry";
import { RISK_KEY } from "../../shared/viewDefs";
import { errorText } from "../hooks/useAppData";
import { api, type RowRequest } from "../lib/api";
import { formatNumber } from "../lib/format";
import { DataTable, type Column, type RowSelect } from "./DataTable";
import { VIEW_COLUMNS } from "./viewTables";

const DETAIL_PAGE = 50;

/** The view's columns without the group's name column; the first text column opens the item. */
export function detailColumns(view: string): Column[] {
  const title = VIEW_DEFS[view]!.group!.title;
  const cols = VIEW_COLUMNS[view]!.filter((c) => c.key !== title);
  const opener = cols.some((c) => c.opens) ? -1 : cols.findIndex((c) => c.key !== RISK_KEY);
  return cols.map((c, i) => (i === opener ? { ...c, opens: true } : c));
}

type State = { rows: Row[]; total: number | null; error: string | null; busy: boolean };

export function GroupRows({ runId, req, item, onOpen, select }: { runId: string; req: RowRequest; item: GroupRow; onOpen: () => void; select?: RowSelect }) {
  const [s, setS] = useState<State>({ rows: [], total: null, error: null, busy: true });
  const seq = useRef(0);
  // A group sort key that is not a column of the rows (the count) sorts them by risk.
  const sort = isColumn(req.view, req.sort) ? req.sort : RISK_KEY;
  const load = (offset: number) => {
    const mine = ++seq.current;
    setS((o) => ({ ...o, busy: true, error: null }));
    api.rows(runId, { ...req, sort, offset, limit: DETAIL_PAGE, item: { module: item.module, id: item.itemId } }).then(
      (p) => mine === seq.current && setS((o) => ({ rows: offset === 0 ? p.rows : [...o.rows, ...p.rows], total: p.total, error: null, busy: false })),
      (err: unknown) => mine === seq.current && setS((o) => ({ ...o, error: errorText(err), busy: false })),
    );
  };
  // Load again from the start when the table's filter or sort changes.
  useEffect(() => load(0), [runId, req, item.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const more = s.total !== null && s.rows.length < s.total;
  return (
    <div className="group-rows">
      <DataTable
        busy={s.busy}
        caption={`${VIEW_DEFS[req.view]!.title}: ${item.title}`}
        columns={detailColumns(req.view)}
        empty={<p className="kit-empty" role="status">{s.busy ? "Loading…" : "Nothing found."}</p>}
        onOpen={onOpen}
        onSort={() => undefined}
        rows={s.rows}
        select={select}
        sort={{ key: sort, dir: req.dir }}
        sortable={false}
      />
      {s.error ? (
        <p className="kit-notice kit-notice--error" role="alert">
          {s.error}{" "}
          <button className="kit-btn kit-btn--sm" onClick={() => load(s.rows.length)} type="button">Retry</button>
        </p>
      ) : null}
      {more && !s.error ? (
        <button className="kit-btn kit-btn--sm group-rows__more" onClick={() => load(s.rows.length)} type="button">
          {`Show more (${formatNumber(s.total! - s.rows.length)} left)`}
        </button>
      ) : null}
    </div>
  );
}
