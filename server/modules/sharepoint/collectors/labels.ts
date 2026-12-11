// File label coverage per site, counted with SharePoint search (D-006): the managed property
// InformationProtectionLabelId is empty on unlabelled files, so one query with a refiner over the
// file types that can take a label gives the label counts, and a second one the total of all
// documents, without a walk of every file (D-021; method from the PnP script sample
// "spo-report-sensitivity-label-coverage", MIT; see THIRD_PARTY_NOTICES.md). Search is
// security-trimmed: it counts only files the account can read. GET only.
import { LABEL_FILE_TYPES, type LibraryLabels } from "../../../../shared/modules/sharepoint/model";
import { UNKNOWN_LABEL } from "../../../../shared/modules/sharepoint/words";
import type { ReadOnlyClient } from "../../../graph/client";
import { spPath, spString } from "./sharepoint";
import { labelById, type LabelCatalog } from "./sites";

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
export function tallyLabels(entries: Entry[], labels: LabelCatalog): Record<string, number> {
  const byLabel: Record<string, number> = {};
  for (const e of entries) {
    const id = e.RefinementName.trim();
    if (!id) continue;
    const name = labelById(labels, id)?.name ?? UNKNOWN_LABEL;
    byLabel[name] = (byLabel[name] ?? 0) + (Number(e.RefinementCount) || 0);
  }
  return byLabel;
}

/** The most sensitive label on at least one file, by its sensitivity value; null when none has one. */
export function topLabel(entries: Entry[], labels: LabelCatalog): LibraryLabels["top"] {
  let top: NonNullable<LibraryLabels["top"]> | null = null;
  for (const e of entries) {
    const id = e.RefinementName.trim();
    const info = id && Number(e.RefinementCount) > 0 ? labelById(labels, id) : null;
    const s = info?.sensitivity ?? null;
    if (info && s !== null && (!top || s > top.sensitivity)) top = { name: info.name, sensitivity: s };
  }
  return top;
}

export function labelsFromSearch(body: SearchBody, siteId: string, labels: LabelCatalog): LibraryLabels {
  const files = Number(body.PrimaryQueryResult?.RelevantResults?.TotalRows ?? 0);
  const entries = labelRefiner(body);
  const byLabel = tallyLabels(entries ?? [], labels);
  const labelled = Object.values(byLabel).reduce((a, b) => a + b, 0);
  return { siteId, driveId: ALL_DRIVES, library: ALL_LIBRARIES, files, labelled: Math.min(labelled, files), byLabel, complete: entries !== null, top: topLabel(entries ?? [], labels) };
}

/** Every document of the site, by search (no refiner: only the total is read). */
export function documentQueryUrl(siteUrl: string): string {
  return searchUrl(siteUrl, `path:"${siteUrl.replace(/"/g, "")}" IsDocument:true`, []);
}

/** The documents of a type that can take a label (LABEL_FILE_TYPES), with the label refiner. */
export function labelQueryUrl(siteUrl: string): string {
  const types = LABEL_FILE_TYPES.map((t) => `FileExtension:${t}`).join(" OR ");
  return searchUrl(siteUrl, `path:"${siteUrl.replace(/"/g, "")}" IsDocument:true (${types})`, [`refiners=${spString("InformationProtectionLabelId")}`]);
}

function searchUrl(siteUrl: string, query: string, extra: string[]): string {
  const params = [`querytext=${spString(query)}`, ...extra, "rowlimit=0", "trimduplicates=false"].join("&");
  return `${spPath(siteUrl, "/_api/search/query")}?${params}`;
}

/** Documents that cannot take a label: all documents less the labelable ones; null when unknown. */
export const otherFilesOf = (all: number | null, labelable: number): number | null => (all === null ? null : Math.max(0, all - labelable));

export async function collectLabels(c: ReadOnlyClient, site: { id: string; url: string }, labels: LabelCatalog): Promise<LibraryLabels> {
  const body = await c.get<SearchBody>("sharepoint", labelQueryUrl(site.url));
  const counted = labelsFromSearch(body, site.id, labels);
  // The total is a second, smaller query; when it fails, the count of other files stays unknown (shown empty).
  const all = await c.get<SearchBody>("sharepoint", documentQueryUrl(site.url)).then(
    (b) => Number(b.PrimaryQueryResult?.RelevantResults?.TotalRows ?? 0),
    () => null,
  );
  return { ...counted, otherFiles: otherFilesOf(all, counted.files) };
}
