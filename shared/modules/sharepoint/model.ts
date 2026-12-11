// SharePoint module: the records a run reads for one site. The item of this module is a site.
import { z } from "zod";
import { isoDate, personSchema, READABILITY } from "../../model";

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
  label: z.object({ id: z.string().max(64), name: z.string().max(256) }).nullable(),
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

export const libraryLabelsSchema = z.object({
  siteId: z.string().max(512),
  driveId: z.string().max(256),
  library: z.string().max(256),
  files: z.number().int().nonnegative(),
  labelled: z.number().int().nonnegative(),
  byLabel: z.record(z.string().max(256), z.number().int().nonnegative()),
  complete: z.boolean(),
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

/** One site with everything read for it: the unit a run stores and replaces. */
export const siteBundleSchema = z.object({
  site: siteSchema,
  links: z.array(sharingLinkSchema),
  broad: z.array(broadGrantSchema),
  labels: z.array(libraryLabelsSchema),
});
export type SiteBundle = z.infer<typeof siteBundleSchema>;

/** The demo tenant's records, flat (shared/modules/sharepoint/demo.ts). */
export interface SiteRecords {
  sites: Site[];
  links: SharingLink[];
  broad: BroadGrant[];
  labels: LibraryLabels[];
}

/** Groups records by site, in site order. */
export function bundlesOf(r: SiteRecords): SiteBundle[] {
  const by = new Map<string, SiteBundle>(r.sites.map((site) => [site.id, { site, links: [], broad: [], labels: [] }]));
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
