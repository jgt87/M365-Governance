// Snapshot data model, shared by the server (writes it) and the dashboard (reads it).
// Findings are not stored: the dashboard derives them with riskModel.ts, so a changed rule
// applies to old snapshots too.
import { z } from "zod";

export const SNAPSHOT_SCHEMA = 1;

/** Whether the signed-in account could read a site's details (D-002, D-005). */
export const READABILITY = ["full", "partial", "none"] as const;
export type Readability = (typeof READABILITY)[number];

export const LINK_SCOPES = ["anonymous", "organization", "users"] as const;
export type LinkScope = (typeof LINK_SCOPES)[number];

export const BROAD_PRINCIPALS = ["everyone", "everyoneExceptExternal", "largeGroup"] as const;
export type BroadPrincipal = (typeof BROAD_PRINCIPALS)[number];

const isoDate = z.string().min(10).max(40);

export const personSchema = z.object({
  name: z.string().max(256),
  email: z.string().max(320).nullable(),
});
export type Person = z.infer<typeof personSchema>;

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

/** The steps of a collection run that can fail on their own. */
export const COLLECT_STEPS = ["label names", "groups", "owners", "links", "broad", "labels"] as const;
export type CollectStep = (typeof COLLECT_STEPS)[number];

export const collectErrorSchema = z.object({
  siteId: z.string().max(512).nullable(),
  step: z.enum(COLLECT_STEPS),
  message: z.string().max(1000),
});
export type CollectError = z.infer<typeof collectErrorSchema>;

export const snapshotSchema = z.object({
  schema: z.literal(SNAPSHOT_SCHEMA),
  id: z.string().regex(/^[0-9TZ-]{15,32}$/),
  demo: z.boolean(),
  tenant: z.object({ id: z.string().max(64), domain: z.string().max(256) }),
  startedAt: isoDate,
  finishedAt: isoDate.nullable(),
  sites: z.array(siteSchema),
  links: z.array(sharingLinkSchema),
  labels: z.array(libraryLabelsSchema),
  broad: z.array(broadGrantSchema),
  errors: z.array(collectErrorSchema),
});
export type Snapshot = z.infer<typeof snapshotSchema>;

export const snapshotSummarySchema = z.object({
  id: z.string(),
  demo: z.boolean(),
  tenantDomain: z.string(),
  startedAt: isoDate,
  finishedAt: isoDate.nullable(),
  sites: z.number().int().nonnegative(),
});
export type SnapshotSummary = z.infer<typeof snapshotSummarySchema>;

export function summarize(s: Snapshot): SnapshotSummary {
  return {
    id: s.id,
    demo: s.demo,
    tenantDomain: s.tenant.domain,
    startedAt: s.startedAt,
    finishedAt: s.finishedAt,
    sites: s.sites.length,
  };
}
