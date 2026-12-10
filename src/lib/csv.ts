// CSV export. A cell that starts with = + - @ tab or CR gets a leading ' so a spreadsheet does
// not run it as a formula (security rules: CSV export). Cells are quoted; CR/LF stay inside quotes.
export type CsvCell = string | number | null;

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: CsvCell): string {
  if (value === null) return "";
  let s = String(value);
  if (typeof value === "string" && FORMULA_START.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(header: string[], rows: CsvCell[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** A file name from a view name and a snapshot id: letters, digits and dashes only. */
export function csvFileName(view: string, snapshotId: string): string {
  return `${view}-${snapshotId}`.replace(/[^A-Za-z0-9-]+/g, "-") + ".csv";
}
