// File label coverage per site, counted with SharePoint search (D-006): the managed property
// InformationProtectionLabelId is empty on unlabelled files, so one query with a refiner over the
// file types that can take a label gives the label counts, and a second one the total of all
// documents, without a walk of every file (D-021; method from the PnP script sample
// "spo-report-sensitivity-label-coverage", MIT; see THIRD_PARTY_NOTICES.md). Search is
// security-trimmed: it counts only files the account can read. GET only.
import { LABEL_FILE_TYPES, type LibraryLabels } from "../../../../shared/modules/sharepoint/model";
import { UNKNOWN_LABEL } from "../../../../shared/modules/sharepoint/words";
import type { ReadOnlyClient } from "../../../graph/client";
import { collectOther } from "./otherFiles";
import { refiner, searchUrl, siteQuery, totalRows, type RefinerEntry as Entry, type SearchBody } from "./search";
import { spString } from "./sharepoint";
import { labelById, type LabelCatalog } from "./sites";

export const ALL_LIBRARIES = "All libraries";
/** driveId of a count that covers every library of the site. */
export const ALL_DRIVES = "*";

const LABEL_REFINER = "InformationProtectionLabelId";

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
  const files = totalRows(body);
  const entries = refiner(body, LABEL_REFINER);
  const byLabel = tallyLabels(entries ?? [], labels);
  const labelled = Object.values(byLabel).reduce((a, b) => a + b, 0);
  return { siteId, driveId: ALL_DRIVES, library: ALL_LIBRARIES, files, labelled: Math.min(labelled, files), byLabel, complete: entries !== null, top: topLabel(entries ?? [], labels) };
}

/** The documents of a type that can take a label (LABEL_FILE_TYPES), with the label refiner. */
export function labelQueryUrl(siteUrl: string): string {
  const types = LABEL_FILE_TYPES.map((t) => `FileExtension:${t}`).join(" OR ");
  return searchUrl(siteUrl, siteQuery(siteUrl, `(${types})`), [`refiners=${spString(LABEL_REFINER)}`]);
}

/** Label counts over the labelable types, then the documents of other types (otherFiles.ts). */
export async function collectLabels(c: ReadOnlyClient, site: { id: string; url: string }, labels: LabelCatalog, maxOtherFiles: number): Promise<LibraryLabels> {
  const body = await c.get<SearchBody>("sharepoint", labelQueryUrl(site.url));
  const counted = labelsFromSearch(body, site.id, labels);
  return { ...counted, ...(await collectOther(c, site.url, counted.files, maxOtherFiles)) };
}
