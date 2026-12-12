// OneDrive module records: one stored item is one OneDrive from the OneDrive usage report (owner,
// address, deleted, last activity, files, storage) with its owner's account from the directory. A
// value the report or the directory did not give is null: unknown, never zero.
import { z } from "zod";
import { isoDate, personSchema } from "../../model";

/** A sign-in name: the common model's address length. */
const address = personSchema.shape.email.unwrap();
const count = z.number().int().min(0);

/**
 * What the directory said about the owner: found ("matched"), not found ("notFound"), not asked
 * because the user list could not be read ("notRead"), or not asked because the report setting
 * hides the owner ("concealed": a hash is never matched).
 */
export const LOOKUPS = ["matched", "notFound", "notRead", "concealed"] as const;
export type Lookup = (typeof LOOKUPS)[number];

export const oneDriveSchema = z.object({
  /** The address in lower case, without a closing "/": the same OneDrive in every run. */
  id: z.string().max(2048),
  /** The OneDrive's address; null when the report gives none or hides it. */
  url: z.string().max(2048).nullable(),
  ownerName: z.string().max(256).nullable(),
  /** The owner's sign-in name (userPrincipalName); null when the report gives none or hides it. */
  ownerUpn: address.nullable(),
  /** isDeleted from the report; null when it gives none. */
  deleted: z.boolean().nullable(),
  lastActivity: isoDate.nullable(),
  files: count.nullable(),
  activeFiles: count.nullable(),
  /** Storage used and allocated in bytes. */
  used: z.number().min(0).nullable(),
  allocated: z.number().min(0).nullable(),
  lookup: z.enum(LOOKUPS),
  /** accountEnabled and userType Guest of the owner; null unless the lookup matched. */
  enabled: z.boolean().nullable(),
  guest: z.boolean().nullable(),
});
export type OneDrive = z.infer<typeof oneDriveSchema>;

export const oneDriveBundleSchema = z.object({ onedrive: oneDriveSchema });
export type OneDriveBundle = z.infer<typeof oneDriveBundleSchema>;

export const oneDriveBundle = (onedrive: OneDrive): OneDriveBundle => ({ onedrive });

/** True when the OneDrive is known to hold files or storage. Unknown counts are not "data". */
export const holdsData = (d: OneDrive): boolean => (d.files ?? 0) > 0 || (d.used ?? 0) > 0;

/** Storage used as a share of the allocation (0 to 1), or null when either is unknown. */
export const usedShare = (d: OneDrive): number | null => (d.used !== null && d.allocated ? d.used / d.allocated : null);
