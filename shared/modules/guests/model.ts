// Guests module records (Entra ID, D-015): one stored item is one guest user, with the invite
// state, when the account was made, the last sign-in when the tenant gives it, and the groups the
// guest is a direct member of.
import { z } from "zod";
import { isoDate, personSchema } from "../../model";

/** An e-mail or sign-in name: the common model's address length. */
const address = personSchema.shape.email.unwrap();

/** externalUserState as Graph names it; null: Graph gives no state (a guest not added by invite). */
export const INVITE_STATES = ["Accepted", "PendingAcceptance"] as const;
export type InviteState = (typeof INVITE_STATES)[number];

/** The most groups kept per guest; the count stays exact up to this number. */
export const MAX_GROUPS = 1000;

export const guestGroupSchema = z.object({ id: z.string().max(64), name: z.string().max(256) });
export type GuestGroup = z.infer<typeof guestGroupSchema>;

export const guestSchema = z.object({
  id: z.string().max(64),
  name: z.string().max(256),
  /** The guest's own e-mail address; null when Graph has none. */
  mail: address.nullable(),
  /** userPrincipalName: "name_partner.example#EXT#@tenant". */
  upn: address,
  enabled: z.boolean(),
  /** createdDateTime: when the guest account was made. */
  created: isoDate.nullable(),
  invite: z.enum(INVITE_STATES).nullable(),
  /** externalUserStateChangeDateTime: when the invite state last changed (the invite was sent or accepted). */
  inviteChanged: isoDate.nullable(),
  /** lastSuccessfulSignInDateTime; null: no sign-in recorded. */
  lastSignIn: isoDate.nullable(),
  /** False without AuditLog.Read.All or Entra ID P1: sign-in unknown, not "never". */
  signInKnown: z.boolean(),
  groups: z.array(guestGroupSchema).max(MAX_GROUPS),
  /** False when the memberships could not be read: groups unknown, not "none". */
  groupsKnown: z.boolean(),
});
export type Guest = z.infer<typeof guestSchema>;

export const guestBundleSchema = z.object({ guest: guestSchema });
export type GuestBundle = z.infer<typeof guestBundleSchema>;

export const guestBundle = (guest: Guest): GuestBundle => ({ guest });

/** The guest's home domain: from the e-mail address, else from the "#EXT#" sign-in name. */
export function guestDomain(g: Guest): string | null {
  const at = g.mail?.split("@")[1];
  if (at) return at.toLowerCase();
  const ext = g.upn.split("#EXT#")[0];
  if (!ext || ext === g.upn) return null;
  const cut = ext.lastIndexOf("_");
  return cut > 0 ? ext.slice(cut + 1).toLowerCase() : null;
}
