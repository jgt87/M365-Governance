// Site inventory (D-005): every site from the SharePoint site usage report (beta; CSV file, JSON pages as fallback). The
// Microsoft 365 group of a site (Teams link, group label) is read when the site is scanned
// (D-007). Calls are GET only (D-006).
import { z } from "zod";
import type { Site } from "../../../../shared/modules/sharepoint/model";
import { UNKNOWN_LABEL } from "../../../../shared/modules/sharepoint/words";
import { GRAPH as G, type ReadOnlyClient } from "../../../graph/client";
import { csvRecords } from "../../../graph/csv";
import { spPath } from "./sharepoint";

const reportRowSchema = z.object({
  siteId: z.string().nullish(),
  siteUrl: z.string().nullish(),
  ownerDisplayName: z.string().nullish(),
  ownerPrincipalName: z.string().nullish(),
  lastActivityDate: z.string().nullish(),
  storageUsedInBytes: z.number().nullish(),
  fileCount: z.number().nullish(),
  rootWebTemplate: z.string().nullish(),
  isDeleted: z.boolean().nullish(),
  siteSensitivityLabelId: z.string().nullish(),
  externalSharing: z.string().nullish(),
  anonymousLinkCount: z.number().nullish(),
  companyLinkCount: z.number().nullish(),
  secureLinkForGuestCount: z.number().nullish(),
  secureLinkForMemberCount: z.number().nullish(),
});
export type ReportRow = z.infer<typeof reportRowSchema>;

export interface GroupInfo {
  id: string;
  isTeam: boolean;
  labelId: string | null;
}

const n = (v: number | null | undefined) => Math.max(0, Math.round(v ?? 0));

/** Normalised URL key: lower case, no trailing slash. */
export const urlKey = (url: string) => url.trim().replace(/\/+$/, "").toLowerCase();

function reportLinks(row: ReportRow): Site["reportLinks"] {
  return { anonymous: n(row.anonymousLinkCount), organization: n(row.companyLinkCount), guest: n(row.secureLinkForGuestCount), member: n(row.secureLinkForMemberCount) };
}

/** The report's plain fields, with null for each one it leaves out. */
function reportFields(row: ReportRow): Pick<Site, "template" | "lastActivity" | "storageBytes" | "fileCount" | "externalSharing"> {
  return {
    template: row.rootWebTemplate ?? null,
    lastActivity: row.lastActivityDate || null,
    storageBytes: row.storageUsedInBytes ?? null,
    fileCount: row.fileCount ?? null,
    externalSharing: row.externalSharing ?? null,
  };
}

/** The report names one owner; group sites get their full owner list later. */
function reportOwner(row: ReportRow): Site["owners"] {
  return row.ownerDisplayName ? [{ name: row.ownerDisplayName, email: row.ownerPrincipalName ?? null }] : [];
}

/** A sensitivity label as a run knows it: its name and Graph's sensitivity value (higher: more sensitive; null: not given). */
export interface LabelInfo {
  name: string;
  sensitivity: number | null;
}

/** The tenant's labels by id, in lower case (labelCatalog). */
export type LabelCatalog = Map<string, LabelInfo>;

/** A label by its id in any case: search gives ids in lower case, the usage report may not. */
export const labelById = (labels: LabelCatalog, id: string): LabelInfo | null => labels.get(id.toLowerCase()) ?? null;

/** A label id with its name and sensitivity from the label list. */
export function namedLabel(id: string | null | undefined, labels: LabelCatalog): Site["label"] {
  if (!id) return null;
  const info = labelById(labels, id);
  return { id, name: info?.name ?? UNKNOWN_LABEL, sensitivity: info?.sensitivity ?? null };
}

/** The site label from the report, else from the site's group. */
function siteLabel(row: ReportRow, group: GroupInfo | null, labels: LabelCatalog): Site["label"] {
  return namedLabel(row.siteSensitivityLabelId || group?.labelId, labels);
}

export function siteFromReport(row: ReportRow, labelNames: LabelCatalog, groups: Map<string, GroupInfo>): Site | null {
  if (row.isDeleted || !row.siteUrl) return null;
  const group = groups.get(urlKey(row.siteUrl)) ?? null;
  return {
    ...reportFields(row),
    id: row.siteId || urlKey(row.siteUrl),
    url: row.siteUrl,
    title: titleFromUrl(row.siteUrl),
    owners: reportOwner(row),
    label: siteLabel(row, group, labelNames),
    groupId: group?.id ?? null,
    isTeam: group?.isTeam === true,
    readability: "pending",
    readError: null,
    reportLinks: reportLinks(row),
  };
}

/** The last path part of a site URL, as a readable title until the site's own title is read. */
export function titleFromUrl(url: string): string {
  const last = urlKey(url).split("/").filter(Boolean).pop() ?? url;
  return decodeURIComponent(last).replace(/[-_]+/g, " ");
}

/** True when the report hides site URLs; the collector then stops with a fix hint. */
export async function namesConcealed(c: ReadOnlyClient): Promise<boolean> {
  const s = await c.get<{ displayConcealedNames?: boolean }>("graph", `${G}/v1.0/admin/reportSettings`);
  return s.displayConcealedNames === true;
}

/** The beta CSV header of each field the tool uses (Graph docs, getSharePointSiteUsageDetail). */
const CSV_TEXT = {
  siteId: "Site Id", siteUrl: "Site URL", ownerDisplayName: "Owner Display Name", ownerPrincipalName: "Owner Principal Name",
  lastActivityDate: "Last Activity Date", rootWebTemplate: "Root Web Template", siteSensitivityLabelId: "Site Sensitivity Label Id",
  externalSharing: "External Sharing",
} as const satisfies Partial<Record<keyof ReportRow, string>>;
const CSV_NUMBER = {
  storageUsedInBytes: "Storage Used (Byte)", fileCount: "File Count", anonymousLinkCount: "Anonymous Link Count",
  companyLinkCount: "Company Link Count", secureLinkForGuestCount: "Secure Link For Guest Count", secureLinkForMemberCount: "Secure Link For Member Count",
} as const satisfies Partial<Record<keyof ReportRow, string>>;

/** One CSV record as a report row; an empty cell is null. */
export function rowFromCsv(rec: Record<string, string>): ReportRow {
  const text = (h: string) => rec[h]?.trim() || null;
  const num = (h: string) => { const v = text(h); return v === null || !Number.isFinite(Number(v)) ? null : Number(v); };
  const row: Record<string, unknown> = { isDeleted: text("Is Deleted")?.toLowerCase() === "true" };
  for (const [k, h] of Object.entries(CSV_TEXT)) row[k] = text(h);
  for (const [k, h] of Object.entries(CSV_NUMBER)) row[k] = num(h);
  return reportRowSchema.parse(row);
}

const REPORT = `${G}/beta/reports/getSharePointSiteUsageDetail(period='D30')`;

/**
 * Every site of the usage report. Read as one CSV file first: the paged JSON form failed for good on
 * a tenant with "503: The continuation cannot be processed currently" (operator, 2026-12-11). If the
 * file fails, the paged form is read, starting again from page one when a page is refused.
 */
export async function reportRows(c: ReadOnlyClient): Promise<ReportRow[]> {
  try {
    const rows = csvRecords(await c.getReportFile(`${REPORT}?$format=text/csv`)).map(rowFromCsv);
    c.log(`site usage report read as one file: ${rows.length} rows`);
    return rows;
  } catch (err) {
    c.log(`the site usage report as one file failed (${err instanceof Error ? err.message : String(err)}); reading it page by page`);
  }
  const raw = await c.getAllRestarting<unknown>("graph", `${REPORT}?$format=application/json`);
  return raw.map((r) => reportRowSchema.parse(r));
}

/** The tenant's labels with their sensitivity value ("lower is less sensitive"; InformationProtectionPolicy.Read). */
export async function labelCatalog(c: ReadOnlyClient): Promise<LabelCatalog> {
  const labels = await c.getAll<{ id: string; name: string; sensitivity?: number | null }>("graph", `${G}/beta/me/security/informationProtection/sensitivityLabels?$select=id,name,sensitivity`);
  return new Map(labels.map((l) => [l.id.toLowerCase(), { name: l.name, sensitivity: Number.isInteger(l.sensitivity) ? l.sensitivity! : null }]));
}

export async function sharePointHost(c: ReadOnlyClient): Promise<string> {
  const root = await c.get<{ siteCollection?: { hostname?: string } }>("graph", `${G}/v1.0/sites/root?$select=siteCollection`);
  const host = root.siteCollection?.hostname;
  if (!host) throw new Error("The root site has no host name.");
  return host;
}

interface RawGroup {
  id: string;
  resourceProvisioningOptions?: string[];
  assignedLabels?: { labelId?: string }[];
}

const NO_GROUP = /^0{8}-0{4}-0{4}-0{4}-0{12}$/;

/** The Microsoft 365 group of one site, or null. Asked per scanned site, not for every group of
 *  the tenant: a large tenant has as many groups as sites (D-007). */
export async function siteGroup(c: ReadOnlyClient, siteUrl: string): Promise<GroupInfo | null> {
  const s = await c.get<{ GroupId?: string | null }>("sharepoint", `${spPath(siteUrl, "/_api/site")}?$select=GroupId`);
  const id = s.GroupId;
  if (!id || NO_GROUP.test(id)) return null;
  const g = await c.get<RawGroup>("graph", `${G}/v1.0/groups/${encodeURIComponent(id)}?$select=id,resourceProvisioningOptions,assignedLabels`);
  return { id: g.id, isTeam: (g.resourceProvisioningOptions ?? []).includes("Team"), labelId: g.assignedLabels?.[0]?.labelId ?? null };
}
