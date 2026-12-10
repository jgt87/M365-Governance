// File label coverage per site, counted with SharePoint search (D-006): the managed property
// InformationProtectionLabelId is empty on unlabelled files, so one query with a refiner gives
// all counts without a walk of every file (method from the PnP script sample
// "spo-report-sensitivity-label-coverage", MIT; see THIRD_PARTY_NOTICES.md). Search is
// security-trimmed: it counts only files the account can read. GET only.
import type { LibraryLabels } from "../../../../shared/modules/sharepoint/model";
import { UNKNOWN_LABEL } from "../../../../shared/modules/sharepoint/words";
import type { ReadOnlyClient } from "../../../graph/client";
import { spPath, spString } from "./sharepoint";

interface SearchBody {
  PrimaryQueryResult?: {
    RelevantResults?: { TotalRows?: number };
    RefinementResults?: { Refiners?: { Name: string; Entries?: { RefinementName: string; RefinementCount: string | number }[] }[] } | null;
  };
}

export const ALL_LIBRARIES = "All libraries";
/** driveId of a count that covers every library of the site. */
export const ALL_DRIVES = "*";

type Entry = { RefinementName: string; RefinementCount: string | number };

function labelRefiner(body: SearchBody): Entry[] | null {
  const refiners = body.PrimaryQueryResult?.RefinementResults?.Refiners ?? [];
  const r = refiners.find((x) => x.Name === "InformationProtectionLabelId");
  return r ? (r.Entries ?? []) : null;
}

/** File counts per label name; entries without a label id are unlabelled files. */
export function tallyLabels(entries: Entry[], names: Map<string, string>): Record<string, number> {
  const byLabel: Record<string, number> = {};
  for (const e of entries) {
    const id = e.RefinementName.trim();
    if (!id) continue;
    const name = names.get(id.toLowerCase()) ?? names.get(id) ?? UNKNOWN_LABEL;
    byLabel[name] = (byLabel[name] ?? 0) + (Number(e.RefinementCount) || 0);
  }
  return byLabel;
}

export function labelsFromSearch(body: SearchBody, siteId: string, names: Map<string, string>): LibraryLabels {
  const files = Number(body.PrimaryQueryResult?.RelevantResults?.TotalRows ?? 0);
  const entries = labelRefiner(body);
  const byLabel = tallyLabels(entries ?? [], names);
  const labelled = Object.values(byLabel).reduce((a, b) => a + b, 0);
  return { siteId, driveId: ALL_DRIVES, library: ALL_LIBRARIES, files, labelled: Math.min(labelled, files), byLabel, complete: entries !== null };
}

export function labelQueryUrl(siteUrl: string): string {
  const query = `path:"${siteUrl.replace(/"/g, "")}" IsDocument:true`;
  const params = [
    `querytext=${spString(query)}`,
    `refiners=${spString("InformationProtectionLabelId")}`,
    "rowlimit=0",
    "trimduplicates=false",
  ].join("&");
  return `${spPath(siteUrl, "/_api/search/query")}?${params}`;
}

export async function collectLabels(c: ReadOnlyClient, site: { id: string; url: string }, names: Map<string, string>): Promise<LibraryLabels> {
  const body = await c.get<SearchBody>("sharepoint", labelQueryUrl(site.url));
  return labelsFromSearch(body, site.id, names);
}
