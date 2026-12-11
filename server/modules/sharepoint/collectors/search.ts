// SharePoint search requests of the label and other-file collectors: GET /_api/search/query only.
import { spPath, spString } from "./sharepoint";

type Entry = { RefinementName: string; RefinementCount: string | number };
/** A result cell; with odata=nometadata the cells are a plain array, with verbose under `results`. */
type Cells = { Key: string; Value: string | null }[] | { results?: { Key: string; Value: string | null }[] };

export interface SearchBody {
  PrimaryQueryResult?: {
    RelevantResults?: { TotalRows?: number; Table?: { Rows?: { Cells?: Cells }[] | { results?: { Cells?: Cells }[] } } };
    RefinementResults?: { Refiners?: { Name: string; Entries?: Entry[] }[] } | null;
  };
}
export type RefinerEntry = Entry;

/** The query of one site's documents: `path:"<site>" IsDocument:true` and more terms. */
export const siteQuery = (siteUrl: string, more = ""): string => `path:"${siteUrl.replace(/"/g, "")}" IsDocument:true${more ? ` ${more}` : ""}`;

/** A search GET; rowlimit 0 (counts only) unless `extra` names one. */
export function searchUrl(siteUrl: string, query: string, extra: string[]): string {
  const rows = extra.some((p) => p.startsWith("rowlimit=")) ? [] : ["rowlimit=0"];
  const params = [`querytext=${spString(query)}`, ...extra, ...rows, "trimduplicates=false"].join("&");
  return `${spPath(siteUrl, "/_api/search/query")}?${params}`;
}

export const totalRows = (body: SearchBody): number => Number(body.PrimaryQueryResult?.RelevantResults?.TotalRows ?? 0);

/** A refiner's entries, or null when the response has no such refiner. */
export function refiner(body: SearchBody, name: string): Entry[] | null {
  const r = (body.PrimaryQueryResult?.RefinementResults?.Refiners ?? []).find((x) => x.Name === name);
  return r ? (r.Entries ?? []) : null;
}

const list = <T,>(v: T[] | { results?: T[] } | undefined): T[] => (Array.isArray(v) ? v : (v?.results ?? []));

/** The result rows as key-value maps. */
export function resultRows(body: SearchBody): Map<string, string | null>[] {
  return list(body.PrimaryQueryResult?.RelevantResults?.Table?.Rows).map((r) => new Map(list(r.Cells).map((c) => [c.Key, c.Value])));
}
