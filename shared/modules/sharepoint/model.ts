// SharePoint module: the records a run reads for one site. The item of this module is a site.
import { z } from "zod";
import { isoDate, personSchema, READABILITY } from "../../model";
import { PS_READ_STATES } from "../tenant/model";
import { LOCK_STATES, SHARING_LEVELS, UNMANAGED_POLICIES } from "../tenant/psNames";

export const LINK_SCOPES = ["anonymous", "organization", "users"] as const;
export type LinkScope = (typeof LINK_SCOPES)[number];

export const BROAD_PRINCIPALS = ["everyone", "everyoneExceptExternal", "largeGroup"] as const;
export type BroadPrincipal = (typeof BROAD_PRINCIPALS)[number];

export const siteSchema = z.object({
  id: z.string().min(1).max(512),
  url: z.string().max(2048),
  title: z.string().max(512),
  template: z.string().max(64).nullable(),
  owners: z.array(personSchema).max(500),
  lastActivity: isoDate.nullable(),
  storageBytes: z.number().nonnegative().nullable(),
  fileCount: z.number().int().nonnegative().nullable(),
  /** The site's label; `sensitivity` is Graph's value for it (higher: more sensitive; absent in older runs). */
  label: z.object({ id: z.string().max(64), name: z.string().max(256), sensitivity: z.number().int().nullable().optional() }).nullable(),
  groupId: z.string().max(64).nullable(),
  isTeam: z.boolean(),
  readability: z.enum(READABILITY),
  readError: z.string().max(500).nullable(),
  /** Link counts from the usage report: known for every site, also when not readable (D-005). */
  reportLinks: z
    .object({
      anonymous: z.number().int().nonnegative(),
      organization: z.number().int().nonnegative(),
      guest: z.number().int().nonnegative(),
      member: z.number().int().nonnegative(),
    })
    .nullable(),
  externalSharing: z.string().max(64).nullable(),
});
export type Site = z.infer<typeof siteSchema>;

/** The link type that lets people change the file (Graph's `link.type`). */
export const EDIT_LINK = "edit";

export const sharingLinkSchema = z.object({
  id: z.string().max(256),
  siteId: z.string().max(512),
  itemId: z.string().max(256),
  itemPath: z.string().max(2048),
  isFolder: z.boolean(),
  scope: z.enum(LINK_SCOPES),
  type: z.string().max(32),
  expires: isoDate.nullable(),
  hasPassword: z.boolean(),
  recipients: z.number().int().nonnegative(),
});
export type SharingLink = z.infer<typeof sharingLinkSchema>;

/**
 * File extensions that SharePoint reads a sensitivity label on (D-021): the Office types whose
 * label it extracts on upload, and PDF ("Supported file types", Microsoft Learn, page
 * sensitivity-labels-sharepoint-onedrive-files, 2026-12-08). MP4 is left out: a tenant must turn
 * it on, and a read-only run cannot see that setting.
 */
export const LABEL_FILE_TYPES = [
  "doc", "docx", "docm", "dot", "dotx", "dotm",
  "xls", "xlt", "xla", "xlc", "xlm", "xlw", "xlsx", "xltx", "xlsm", "xltm", "xlam", "xlsb",
  "ppt", "pot", "pps", "ppa", "pptx", "ppsx", "ppsxm", "potx", "ppam", "pptm", "potm", "ppsm",
  "pdf",
] as const;

/** One document of a type that cannot take a label, as search gives it. */
export const otherFileSchema = z.object({
  name: z.string().max(400),
  /** The extension, lower case, without the dot. */
  type: z.string().max(32),
  url: z.string().max(2048),
  modified: z.string().max(40).nullable(),
});
export type OtherFile = z.infer<typeof otherFileSchema>;

export const libraryLabelsSchema = z.object({
  siteId: z.string().max(512),
  driveId: z.string().max(256),
  library: z.string().max(256),
  /** Files of a type in LABEL_FILE_TYPES (all documents in runs before D-021). */
  files: z.number().int().nonnegative(),
  labelled: z.number().int().nonnegative(),
  /** Documents of other types, which cannot take a label; null: not counted (absent in older runs). */
  otherFiles: z.number().int().nonnegative().nullable().optional(),
  /** otherFiles per extension (lower case, no dot); null: not counted (absent in older runs). */
  otherTypes: z.record(z.string().max(32), z.number().int().nonnegative()).nullable().optional(),
  /** The newest of those files, up to the limit per site (D-022); null: the list could not be read. */
  otherList: z.array(otherFileSchema).max(100_000).nullable().optional(),
  byLabel: z.record(z.string().max(256), z.number().int().nonnegative()),
  complete: z.boolean(),
  /** The most sensitive label on the files, by Graph's sensitivity value; null: none with a known value (absent in older runs). */
  top: z.object({ name: z.string().max(256), sensitivity: z.number().int() }).nullable().optional(),
});
export type LibraryLabels = z.infer<typeof libraryLabelsSchema>;

export const broadGrantSchema = z.object({
  siteId: z.string().max(512),
  principal: z.enum(BROAD_PRINCIPALS),
  principalName: z.string().max(256),
  memberCount: z.number().int().nonnegative().nullable(),
  role: z.string().max(128),
  path: z.string().max(2048),
});
export type BroadGrant = z.infer<typeof broadGrantSchema>;

/** The scan steps of a site that can fail on their own. */
export const SITE_STEPS = ["label names", "groups", "owners", "links", "broad", "labels"] as const;
export type SiteStep = (typeof SITE_STEPS)[number];

const psSharing = z.enum(SHARING_LEVELS).nullable();

/**
 * The site's policies only PowerShell gives (Get-SPOSite -Identity, D-026), read for every listed
 * site in its own step after the site list (operator "1b", 2026-12-11). A null value: PowerShell gave none or one this version does not know ("Not available").
 * The names are those of tenant/psNames.ts.
 */
export const sitePsSchema = z.object({
  state: z.enum(PS_READ_STATES),
  /** When PowerShell read these values; a later run that cannot read them keeps them with this date (D-025). */
  readAt: isoDate.nullable(),
  /** Why the read failed (state notReadable). */
  note: z.string().max(500).nullable(),
  /** SharingCapability of the site, and of the tenant (Get-SPOTenant) when it was read. */
  sharing: psSharing,
  tenantSharing: psSharing,
  /** ConditionalAccessPolicy: access from unmanaged devices. */
  unmanagedDevices: z.enum(UNMANAGED_POLICIES).nullable(),
  /** LockState. */
  lockState: z.enum(LOCK_STATES).nullable(),
  /** RestrictedAccessControl: only members of named groups can open the site. */
  restricted: z.boolean().nullable(),
});
export type SitePs = z.infer<typeof sitePsSchema>;

/** A site's PowerShell facts when no session was connected (D-026). */
export const SITE_PS_NOT_CONNECTED: SitePs = { state: "notConnected", readAt: null, note: null, sharing: null, tenantSharing: null, unmanagedDevices: null, lockState: null, restricted: null };

/** One site with everything read for it: the unit a run stores and replaces. */
export const siteBundleSchema = z.object({
  site: siteSchema,
  links: z.array(sharingLinkSchema),
  broad: z.array(broadGrantSchema),
  labels: z.array(libraryLabelsSchema),
  /** The PowerShell facts; absent until a scan read them (and in runs before D-026): "Not available". */
  ps: sitePsSchema.optional(),
});
export type SiteBundle = z.infer<typeof siteBundleSchema>;

/** The demo tenant's records, flat (shared/modules/sharepoint/demo.ts). */
export interface SiteRecords {
  sites: Site[];
  links: SharingLink[];
  broad: BroadGrant[];
  labels: LibraryLabels[];
  /** PowerShell facts per site id; a site without an entry has none. */
  ps?: Record<string, SitePs>;
}

/** Groups records by site, in site order. */
export function bundlesOf(r: SiteRecords): SiteBundle[] {
  const one = (site: Site): SiteBundle => {
    const ps = r.ps?.[site.id];
    return ps ? { site, links: [], broad: [], labels: [], ps } : { site, links: [], broad: [], labels: [] };
  };
  const by = new Map<string, SiteBundle>(r.sites.map((site) => [site.id, one(site)]));
  for (const l of r.links) by.get(l.siteId)?.links.push(l);
  for (const g of r.broad) by.get(g.siteId)?.broad.push(g);
  for (const l of r.labels) by.get(l.siteId)?.labels.push(l);
  return [...by.values()];
}

/** Site addresses an operator asks to scan: https on a SharePoint host, at most this many. */
export const MAX_SELECTED_SITES = 5000;
export const siteUrlSchema = z
  .string()
  .max(2048)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" && /\.sharepoint\.com$/i.test(u.hostname);
    } catch {
      return false;
    }
  }, "Not a SharePoint site address.");
