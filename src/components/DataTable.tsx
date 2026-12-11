import type { ReactNode } from "react";
import type { Row } from "../../shared/rows";
import { RISK_KEY } from "../../shared/viewDefs";
import { Icon } from "../styles/kit/react/Icon";
import { SelectBox } from "./SelectBox";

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
/**
 * The sort arrow after a header title, as an SVG (el-table: "the sort arrow is SVG, after the header
 * title"; the element check, 2026-12-11). It replaces the kit's drawn ::after mark (base.css).
 */
export function SortMark({ dir }: { dir: SortDir | null }) {
  return <Icon name={dir === null ? "arrow-up-down" : dir === "asc" ? "arrow-up" : "arrow-down"} />;
}

/** Row check boxes (the Findings view's picks): whether a row is picked, and picking it. */
export interface RowSelect {
  has: (row: Row) => boolean;
  set: (row: Row, on: boolean) => void;
  /** The check box's name, with the row's context ("Select Anyone link, plan.docx"). */
  label: (row: Row) => string;
}

export const nextSort =(s: Sort, key: string): Sort => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === RISK_KEY ? "desc" : "asc" });

/**
 * Native table with sortable headers (aria-sort) and a sticky header row. The server sorts. With
 * sortable false (the rows of an opened group, sorted as their group table is) the headers are text
 * and the table sits inside its group row instead of scrolling on its own.
 */
export function DataTable({ caption, columns, rows, sort, onSort, onOpen, empty, busy, sortable = true, select }: {
  caption: string; columns: Column[]; rows: Row[]; sort: Sort; onSort: (s: Sort) => void; onOpen?: (row: Row) => void; empty: ReactNode; busy: boolean; sortable?: boolean; select?: RowSelect;
}) {
  return (
    <div aria-busy={busy || undefined} className={sortable ? "kit-table-wrap kit-table-wrap--scroll view__table" : "group-rows__table"}>
      <table className="kit-table">
        <caption className="kit-sr-only">{caption}</caption>
        <thead>
          <tr>
            {select ? (
              <th className="kit-table__select" scope="col">
                <span className="kit-sr-only">Select</span>
              </th>
            ) : null}
            {columns.map((c) => (
              <th aria-sort={sortable && sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined} className={c.num ? "kit-num" : undefined} key={c.key} scope="col">
                {sortable ? (
                  <button className="kit-table__sort" onClick={() => onSort(nextSort(sort, c.key))} type="button">
                    {c.label}
                    <SortMark dir={sort.key === c.key ? sort.dir : null} />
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
              <td colSpan={columns.length + (select ? 1 : 0)}>{empty}</td>
            </tr>
          ) : (
            rows.map((r) => <DataRow columns={columns} key={r.key} onOpen={onOpen} row={r} select={select} />)
          )}
        </tbody>
      </table>
    </div>
  );
}

function DataRow({ row, columns, onOpen, select }: { row: Row; columns: Column[]; onOpen?: (row: Row) => void; select?: RowSelect }) {
  const picked = select?.has(row) ?? false;
  return (
    <tr aria-selected={select ? picked : undefined} className={onOpen ? "data-row--open" : undefined} onClick={onOpen ? () => onOpen(row) : undefined}>
      {select ? (
        <td className="kit-table__select">
          <SelectBox label={select.label(row)} onChange={(on) => select.set(row, on)} state={picked ? "all" : "none"} />
        </td>
      ) : null}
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
