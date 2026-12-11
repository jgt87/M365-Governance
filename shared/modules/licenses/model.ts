// Licenses module records (Entra ID, D-015): the tenant's subscribed products and the users who
// hold a license. One stored item is one product or one user; both kinds share the bundle type,
// told apart by `kind`.
import { z } from "zod";
import { isoDate } from "../../model";

/** Subscription states as Graph names them (subscribedSku.capabilityStatus). */
export const PRODUCT_STATES = ["Enabled", "Warning", "Suspended", "Deleted", "LockedOut"] as const;
export type ProductState = (typeof PRODUCT_STATES)[number];

export const productSchema = z.object({
  /** Graph's skuId. */
  id: z.string().max(64),
  /** Graph's skuPartNumber, for example "ENTERPRISEPACK". */
  name: z.string().max(128),
  /** Display name from Microsoft's product list when the item was read ("Office 365 E3"), else the code. */
  title: z.string().max(256),
  status: z.enum(PRODUCT_STATES),
  /** prepaidUnits: active, in the grace period (warning), suspended. */
  enabled: z.number().int().min(0),
  warning: z.number().int().min(0),
  suspended: z.number().int().min(0),
  /** consumedUnits: licenses assigned. */
  assigned: z.number().int().min(0),
  appliesTo: z.string().max(32),
});
export type Product = z.infer<typeof productSchema>;

/** A licensed user against the list of shared mailboxes (sharedMailbox below). */
export const MAILBOX_STATES = ["yes", "no", "notConnected", "notReadable"] as const;
export type MailboxState = (typeof MAILBOX_STATES)[number];

export const licenseUserSchema = z.object({
  id: z.string().max(64),
  name: z.string().max(256),
  /** userPrincipalName: the sign-in name. */
  upn: z.string().max(320),
  enabled: z.boolean(),
  guest: z.boolean(),
  /** Display names of the assigned products (see Product.title). */
  products: z.array(z.string().max(256)).max(100),
  /** Latest activity in any service from the active user report; null: none in the report period. */
  lastActivity: isoDate.nullable(),
  /** False when the report could not be read or did not list the user: activity unknown, not "none". */
  activityKnown: z.boolean(),
  /** lastSuccessfulSignInDateTime; null: no sign-in recorded. */
  lastSignIn: isoDate.nullable(),
  /** False without AuditLog.Read.All or Entra ID P1: sign-in unknown, not "never". */
  signInKnown: z.boolean(),
  /**
   * employeeLeaveDateTime: the day the person leaves (D-024); null: not set. Entra Connect fills it
   * only when IT maps an AD attribute to it. Optional: runs before D-024 do not have it.
   */
  leaveDate: isoDate.nullable().optional(),
  /** False or missing when the end date could not be read (permission or role): unknown, not "not set". */
  leaveKnown: z.boolean().optional(),
  /** onPremisesSyncEnabled: true when the account comes from Active Directory. */
  synced: z.boolean().optional(),
  /**
   * Whether the account is a shared mailbox (Exchange Online Get-EXOMailbox, D-026): yes or no when
   * PowerShell read the list; notConnected without a session, notReadable when the read failed.
   * Optional: runs before D-026 do not have it ("Not available").
   */
  sharedMailbox: z.enum(MAILBOX_STATES).optional(),
});
export type LicenseUser = z.infer<typeof licenseUserSchema>;

export const licenseBundleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("product"), product: productSchema }),
  z.object({ kind: z.literal("user"), user: licenseUserSchema }),
]);
export type LicenseBundle = z.infer<typeof licenseBundleSchema>;

export const productBundle = (product: Product): LicenseBundle => ({ kind: "product", product });
export const userBundle = (user: LicenseUser): LicenseBundle => ({ kind: "user", user });

/** Licenses bought and not assigned. */
export const unusedOf = (p: Product): number => Math.max(0, p.enabled + p.warning - p.assigned);
