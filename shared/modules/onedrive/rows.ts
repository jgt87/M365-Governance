// OneDrive module rows for one OneDrive bundle. Pure. A value the report or the directory did not
// give says "Not available", one the report setting hides says so, never zero or empty.
import type { Finding } from "../../findings";
import { makeRow, topLevel, type Row, type SortValue } from "../../rows";
import type { Lookup, OneDrive, OneDriveBundle } from "./model";
import { findingsForBundle } from "./rules";
import { LAST_ACTIVITY_COLUMN, type OneDriveViewKey } from "./views";
import { ACCOUNT_WORD, CONCEALED, NOT_AVAILABLE, NOT_IN_DIRECTORY, USER_TYPE_WORD, YES_NO_WORD } from "./words";

/** A report value, or why there is none: hidden by the report setting, or not given. */
const given = (d: OneDrive, v: SortValue): SortValue => v ?? (d.lookup === "concealed" ? CONCEALED : NOT_AVAILABLE);

/** What the owner cells show when the directory gave no account. */
const NO_ACCOUNT: Record<Exclude<Lookup, "matched">, string> = { notFound: NOT_IN_DIRECTORY, notRead: NOT_AVAILABLE, concealed: CONCEALED };

function ownerCells(d: OneDrive): Record<string, SortValue> {
  if (d.lookup !== "matched") return { ownerAccount: NO_ACCOUNT[d.lookup], ownerType: NO_ACCOUNT[d.lookup] };
  return {
    ownerAccount: d.enabled === null ? NOT_AVAILABLE : d.enabled ? ACCOUNT_WORD.on : ACCOUNT_WORD.off,
    ownerType: d.guest === null ? NOT_AVAILABLE : d.guest ? USER_TYPE_WORD.guest : USER_TYPE_WORD.member,
  };
}

const known = (v: SortValue): SortValue => v ?? NOT_AVAILABLE;

function oneDriveRow(d: OneDrive, findings: Finding[]): Row {
  return makeRow("onedrive", d.id, d.id, topLevel(findings), {
    owner: given(d, d.ownerName),
    ownerUpn: given(d, d.ownerUpn),
    ...ownerCells(d),
    url: given(d, d.url),
    [LAST_ACTIVITY_COLUMN.key]: known(d.lastActivity),
    files: known(d.files),
    activeFiles: known(d.activeFiles),
    used: known(d.used),
    allocated: known(d.allocated),
    deleted: d.deleted === null ? NOT_AVAILABLE : d.deleted ? YES_NO_WORD.yes : YES_NO_WORD.no,
  });
}

/** The title of one OneDrive: its owner, else its address, else why neither is shown. */
export const oneDriveTitle = (d: OneDrive): string => String(given(d, d.ownerName ?? d.ownerUpn ?? d.url));

/** The rows of one OneDrive in this module's view, and its findings. */
export function rowsForBundle(b: OneDriveBundle, now: number): { findings: Finding[]; rows: Record<OneDriveViewKey, Row[]> } {
  const findings = findingsForBundle(b, now);
  return { findings, rows: { onedrives: [oneDriveRow(b.onedrive, findings)] } };
}
