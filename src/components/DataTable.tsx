import { useMemo, useState, type ReactNode } from "react";
import { sortRows, type Row, type SortDir } from "../lib/tableModel";
import { NO_VALUE } from "../lib/wording";

export interface Column {
  key: string;
  label: string;
  num?: boolean;
  /** This column's cell is the button that opens the row's details. */
  opens?: boolean;
  render?: (row: Row) => ReactNode;
}

const DEFAULT_SORT = { key: "risk", dir: "desc" as SortDir };

/** Native table with sortable headers (aria-sort), a sticky header row and an empty row. */
export function DataTable({ caption, columns, rows, onOpen, empty }: { caption: string; columns: Column[]; rows: Row[]; onOpen?: (row: Row) => void; empty: ReactNode }) {
  const [sort, setSort] = useState(DEFAULT_SORT);
  const sorted = useMemo(() => sortRows(rows, sort.key, sort.dir), [rows, sort]);
  const toggle = (key: string) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "risk" ? "desc" : "asc" }));
  return (
    <div className="kit-table-wrap kit-table-wrap--scroll">
      <table className="kit-table">
        <caption className="kit-sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th aria-sort={sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className={c.num ? "kit-num" : undefined} key={c.key} scope="col">
                <button className="kit-table__sort" onClick={() => toggle(c.key)} type="button">
                  {c.label}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <tr>
              <td colSpan={columns.length}>{empty}</td>
            </tr>
          ) : (
            sorted.map((r) => <DataRow columns={columns} key={r.key} onOpen={onOpen} row={r} />)
          )}
        </tbody>
      </table>
    </div>
  );
}

function DataRow({ row, columns, onOpen }: { row: Row; columns: Column[]; onOpen?: (row: Row) => void }) {
  return (
    <tr className={onOpen ? "data-row--open" : undefined} onClick={onOpen ? () => onOpen(row) : undefined}>
      {columns.map((c) => {
        const content = c.render ? c.render(row) : (row.cells[c.key] ?? NO_VALUE);
        return (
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
                {content}
              </button>
            ) : (
              content
            )}
          </td>
        );
      })}
    </tr>
  );
}
