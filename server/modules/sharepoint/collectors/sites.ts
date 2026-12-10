// Site inventory (D-005): every site from the SharePoint site usage report (beta, JSON). The
// Microsoft 365 group of a site (Teams link, group label) is read when the site is scanned
// (D-007). Calls are GET only (D-006).
import { z } from "zod";
import type { Site } from "../../../../shared/modules/sharepoint/model";
import { UNKNOWN_LABEL } from "../../../../shared/modules/sharepoint/words";
import { GRAPH as G, type ReadOnlyClient } from "../../../graph/client";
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

/** A label id with its name from the label list. */
export function namedLabel(id: string | null | undefined, names: Map<string, string>): Site["label"] {
  return id ? { id, name: names.get(id) ?? UNKNOWN_LABEL } : null;
}

/** The site label from the report, else from the site's group. */
function siteLabel(row: ReportRow, group: GroupInfo | null, names: Map<string, string>): Site["label"] {
  return namedLabel(row.siteSensitivityLabelId || group?.labelId, names);
}

export function siteFromReport(row: ReportRow, labelNames: Map<string, string>, groups: Map<string, GroupInfo>): Site | null {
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

export async function reportRows(c: ReadOnlyClient): Promise<ReportRow[]> {
  const raw = await c.getAll<unknown>("graph", `${G}/beta/reports/getSharePointSiteUsageDetail(period='D30')?$format=application/json`);
  return raw.map((r) => reportRowSchema.parse(r));
}

export async function labelNames(c: ReadOnlyClient): Promise<Map<string, string>> {
  const labels = await c.getAll<{ id: string; name: string }>("graph", `${G}/beta/me/security/informationProtection/sensitivityLabels?$select=id,name`);
  return new Map(labels.map((l) => [l.id, l.name]));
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
