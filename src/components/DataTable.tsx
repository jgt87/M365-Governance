import type { ReactNode } from "react";
import type { Row } from "../../shared/rows";
import { RISK_KEY } from "../../shared/viewDefs";

export interface Column {
  key: string;
  label: string;
  num?: boolean;
  /** This column's cell is the button that opens the row's details. */
  opens?: boolean;
  render: (row: Row) => ReactNode;
}

export type SortDir = "asc" | "desc";
export interface Sort {
  key: string;
  dir: SortDir;
}

/** The next sort after a header click: the same column flips; a new one starts high-first for risk. */
export const nextSort = (s: Sort, key: string): Sort => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === RISK_KEY ? "desc" : "asc" });

/**
 * Native table with sortable headers (aria-sort) and a sticky header row. The server sorts. With
 * sortable false (the rows of an opened group, sorted as their group table is) the headers are text
 * and the table sits inside its group row instead of scrolling on its own.
 */
export function DataTable({ caption, columns, rows, sort, onSort, onOpen, empty, busy, sortable = true }: {
  caption: string; columns: Column[]; rows: Row[]; sort: Sort; onSort: (s: Sort) => void; onOpen?: (row: Row) => void; empty: ReactNode; busy: boolean; sortable?: boolean;
}) {
  return (
    <div aria-busy={busy || undefined} className={sortable ? "kit-table-wrap kit-table-wrap--scroll view__table" : "group-rows__table"}>
      <table className="kit-table">
        <caption className="kit-sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th aria-sort={sortable && sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className={c.num ? "kit-num" : undefined} key={c.key} scope="col">
                {sortable ? (
                  <button className="kit-table__sort" onClick={() => onSort(nextSort(sort, c.key))} type="button">
                    {c.label}
                  </button>
                ) : (
                  c.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length}>{empty}</td>
            </tr>
          ) : (
            rows.map((r) => <DataRow columns={columns} key={r.key} onOpen={onOpen} row={r} />)
          )}
        </tbody>
      </table>
    </div>
  );
}

function DataRow({ row, columns, onOpen }: { row: Row; columns: Column[]; onOpen?: (row: Row) => void }) {
  return (
    <tr className={onOpen ? "data-row--open" : undefined} onClick={onOpen ? () => onOpen(row) : undefined}>
      {columns.map((c) => (
        <td className={c.num ? "kit-num" : undefined} key={c.key}>
          {c.opens && onOpen ? (
            // The keyboard path to the details; the row click is the pointer path.
            <button
              className="table-open"
              onClick={(e) => {
                e.stopPropagation();
                onOpen(row);
              }}
              type="button"
            >
              {c.render(row)}
            </button>
          ) : (
            c.render(row)
          )}
        </td>
      ))}
    </tr>
  );
}
