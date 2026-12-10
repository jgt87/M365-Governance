// CSV export, written by the server one row at a time. A cell that starts with = + - @ tab or CR
// gets a leading ' so a spreadsheet does not run it as a formula (security rules: CSV export).
// Cells are quoted; CR/LF stay inside quotes.
import { MODULES } from "./registry";
import type { Row, SortValue } from "./rows";
import { MODULE_KEY, RISK_KEY, type ColumnDef, type ViewDef } from "./viewDefs";
import { RISK_WORD } from "./words";

export type CsvCell = SortValue;

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: CsvCell): string {
  if (value === null) return "";
  let s = String(value);
  if (typeof value === "string" && FORMULA_START.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const line = (cells: CsvCell[]) => cells.map(csvCell).join(",") + "\r\n";

export function toCsv(header: string[], rows: CsvCell[][]): string {
  return [header, ...rows].map(line).join("");
}

export function csvHeader(def: ViewDef): string {
  return line(def.columns.map((c) => c.label));
}

function csvValue(c: ColumnDef, row: Row): CsvCell {
  if (c.key === RISK_KEY) return row.level ? RISK_WORD[row.level] : null;
  if (c.key === MODULE_KEY) return MODULES[row.module].title;
  return row.cells[c.key] ?? null;
}

/** One row: the risk as a word, the module by its title, other cells as their raw value. */
export function csvLine(def: ViewDef, row: Row): string {
  return line(def.columns.map((c) => csvValue(c, row)));
}

/** A file name from a view name and a run id: letters, digits and dashes only. */
export function csvFileName(view: string, runId: string): string {
  return `${view}-${runId}`.replace(/[^A-Za-z0-9-]+/g, "-") + ".csv";
}
