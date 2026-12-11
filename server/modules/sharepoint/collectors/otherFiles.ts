// Documents of a site that cannot take a sensitivity label (D-021, D-022): one search counts all
// documents with a refiner per file extension; a second reads the newest files of the other
// types, page by page, up to the limit per site. GET only.
import { LABEL_FILE_TYPES, type LibraryLabels, type OtherFile } from "../../../../shared/modules/sharepoint/model";
import type { ReadOnlyClient } from "../../../graph/client";
import { spString } from "./sharepoint";
import { refiner, resultRows, searchUrl, siteQuery, totalRows, type RefinerEntry, type SearchBody } from "./search";

const LABELABLE = new Set<string>(LABEL_FILE_TYPES);
/** Rows per search page; search returns at most 500. */
export const PAGE_ROWS = 500;
/** Extension bins of the refiner: far more than a site has (filter=<bins>/<min count>/<prefix>). */
const EXTENSION_REFINER = "FileExtension(filter=600/0/*)";

/** Every document of the site, with a count per file extension. */
export function documentQueryUrl(siteUrl: string): string {
  return searchUrl(siteUrl, siteQuery(siteUrl), [`refiners=${spString(EXTENSION_REFINER)}`]);
}

/** One page of the newest documents of a type that cannot take a label. */
export function otherListUrl(siteUrl: string, start: number, rows: number): string {
  const not = LABEL_FILE_TYPES.map((t) => `-FileExtension:${t}`).join(" ");
  return searchUrl(siteUrl, siteQuery(siteUrl, not), [
    `selectproperties=${spString("Filename,Path,FileExtension,LastModifiedTime")}`,
    `sortlist=${spString("LastModifiedTime:descending")}`,
    `startrow=${start}`,
    `rowlimit=${rows}`,
  ]);
}

/** Documents that cannot take a label: all documents less the labelable ones; null when unknown. */
export const otherFilesOf = (all: number | null, labelable: number): number | null => (all === null ? null : Math.max(0, all - labelable));

/** Counts per extension that cannot take a label; an empty extension counts as "(none)". */
export function otherTypesOf(entries: RefinerEntry[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of entries) {
    const type = e.RefinementName.trim().toLowerCase().replace(/^\./, "") || "(none)";
    const n = Number(e.RefinementCount) || 0;
    if (n > 0 && !LABELABLE.has(type)) out[type] = (out[type] ?? 0) + n;
  }
  return out;
}

/** One search row as a file; null without an address. */
export function otherFileOf(row: Map<string, string | null>): OtherFile | null {
  const url = row.get("Path");
  if (!url) return null;
  const name = row.get("Filename") || url.slice(url.lastIndexOf("/") + 1);
  const type = (row.get("FileExtension") || "").toLowerCase().replace(/^\./, "") || "(none)";
  return { name: name.slice(0, 400), type: type.slice(0, 32), url: url.slice(0, 2048), modified: row.get("LastModifiedTime") || null };
}

/** The newest files of the other types, up to `max`. */
export async function readOtherList(c: ReadOnlyClient, siteUrl: string, max: number): Promise<OtherFile[]> {
  const out: OtherFile[] = [];
  while (out.length < max) {
    const body = await c.get<SearchBody>("sharepoint", otherListUrl(siteUrl, out.length, Math.min(PAGE_ROWS, max - out.length)));
    const rows = resultRows(body);
    out.push(...rows.map(otherFileOf).filter((f): f is OtherFile => f !== null));
    if (rows.length === 0 || out.length >= totalRows(body)) break;
  }
  return out.slice(0, max);
}

type OtherCounts = Pick<LibraryLabels, "otherFiles" | "otherTypes" | "otherList">;

/** The other-file counts and list of one site; a failed request leaves its part null. */
export async function collectOther(c: ReadOnlyClient, siteUrl: string, labelable: number, max: number): Promise<OtherCounts> {
  const body = await c.get<SearchBody>("sharepoint", documentQueryUrl(siteUrl)).catch(() => null);
  if (!body) return { otherFiles: null, otherTypes: null, otherList: null };
  const entries = refiner(body, "FileExtension");
  const otherFiles = otherFilesOf(totalRows(body), labelable);
  const otherTypes = entries ? otherTypesOf(entries) : null;
  const otherList = otherFiles ? await readOtherList(c, siteUrl, max).catch(() => null) : [];
  return { otherFiles, otherTypes, otherList };
}
