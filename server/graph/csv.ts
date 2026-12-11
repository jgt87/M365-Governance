// Reads the CSV files of Microsoft Graph reports (RFC 4180: quoted fields, "" inside quotes,
// CRLF or LF line ends, a byte order mark at the start).

interface CsvState {
  rows: string[][];
  row: string[];
  field: string;
  quoted: boolean;
}

function endRow(s: CsvState): void {
  s.row.push(s.field);
  if (s.row.length > 1 || s.row[0] !== "") s.rows.push(s.row);
  s.row = [];
  s.field = "";
}

/** One character inside quotes; returns how many characters it used (2 for a doubled quote). */
function quotedChar(s: CsvState, ch: string, next: string | undefined): number {
  if (ch !== '"') s.field += ch;
  else if (next === '"') { s.field += '"'; return 2; }
  else s.quoted = false;
  return 1;
}

/** One character outside quotes. */
function plainChar(s: CsvState, ch: string): void {
  if (ch === '"') s.quoted = true;
  else if (ch === ",") { s.row.push(s.field); s.field = ""; }
  else if (ch === "\n") endRow(s);
  else if (ch !== "\r") s.field += ch;
}

/** The rows of a CSV text, each a list of fields; blank lines are left out. */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const s: CsvState = { rows: [], row: [], field: "", quoted: false };
  for (let i = 0; i < src.length; ) {
    if (s.quoted) i += quotedChar(s, src[i], src[i + 1]);
    else plainChar(s, src[i++]);
  }
  if (s.field !== "" || s.row.length) endRow(s);
  return s.rows;
}

/** CSV rows as records keyed by the header line. */
export function csvRecords(text: string): Record<string, string>[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), r[i] ?? ""])));
}
