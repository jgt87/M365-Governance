// What a table view is: its columns and wording. Shared by the server (queries, CSV export) and
// the dashboard (rendering). Each module defines its own views; shared/modules.ts lists them all.

/** How a column's raw value is shown; the server only sorts and filters raw values. */
export type ColumnFormat = "risk" | "module" | "text" | "number" | "bytes" | "percent" | "date" | "readability" | "scan";

export interface ColumnDef {
  key: string;
  label: string;
  format: ColumnFormat;
  /** This column's cell is the button that opens the row's item. */
  opens?: boolean;
}

/**
 * A view shown one row per item (site): the item's highest risk, its name, a tag for each value of
 * the tag cells with its count, and its number of rows; the item's rows open below it. The rows
 * stay as they are: the server groups them per query, and the CSV export keeps one line per row.
 */
export interface GroupDef {
  /** The cell that names the item, the same in every row of it; the group row's name and sort key. */
  title: string;
  /** The cells whose values, joined, make a tag ("Anyone · edit"). */
  tag: string[];
  /** The heading of the tags column. */
  tagLabel: string;
  /** What one group is: "site". */
  noun: string;
}

export interface ViewDef {
  title: string;
  intro: string;
  noun: string;
  columns: ColumnDef[];
  group?: GroupDef;
}

/** In a module's item view: when the item was scanned in detail (ISO time, or null: not yet). */
export const SCANNED_KEY = "scanned";
/** In a module's item view: 1 when the scan is from an earlier run (the item had no activity since). */
export const SCANNED_EARLIER_KEY = "scannedEarlier";

/** A grouped view's sort key for the number of rows in a group. */
export const GROUP_ROWS_KEY = "rows";

/** The risk column's key: sorted by the row's level, written as a word, left out of text search. */
export const RISK_KEY = "risk";

/** The module column's key: sorted by the row's module, shown as the module's title. */
export const MODULE_KEY = "module";

export const col = (key: string, label: string, format: ColumnFormat = "text", opens = false): ColumnDef => ({ key, label, format, opens });
export const RISK_COLUMN = col(RISK_KEY, "Risk", "risk");
