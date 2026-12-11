// Groups module records (D-015): one stored item is one Microsoft 365 group, with its team when it
// has one: owners, member and guest counts, visibility, created date and the last activity from
// the usage reports. A value the tenant did not give is unknown ("Known" false), never "none".
import { z } from "zod";
import { isoDate, personSchema } from "../../model";

/** An e-mail address: the common model's address length. */
const address = personSchema.shape.email.unwrap();

/** visibility as Graph names it; null: Graph gives none. */
export const VISIBILITIES = ["Public", "Private", "HiddenMembership"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** The most owner and guest names kept per group; the counts stay exact. */
export const MAX_NAMES = 200;

const name = z.string().max(256);

export const groupSchema = z.object({
  id: z.string().max(64),
  name,
  /** The group's e-mail address; null when Graph has none. */
  mail: address.nullable(),
  visibility: z.enum(VISIBILITIES).nullable(),
  /** True when the group has a team (resourceProvisioningOptions holds "Team"). */
  team: z.boolean(),
  /** createdDateTime. */
  created: isoDate.nullable(),
  /** Owner names, at most MAX_NAMES; ownerCount is exact. */
  owners: z.array(name).max(MAX_NAMES),
  ownerCount: z.number().int().min(0),
  /** False when the owners could not be read: owners unknown, not "none". */
  ownersKnown: z.boolean(),
  memberCount: z.number().int().min(0),
  /** Guest members' names, at most MAX_NAMES; guestCount is exact. */
  guests: z.array(name).max(MAX_NAMES),
  guestCount: z.number().int().min(0),
  /** False when the members could not be read: counts unknown, not zero. */
  membersKnown: z.boolean(),
  /** The newest activity date of the group and team usage reports; null: none recorded. */
  lastActivity: isoDate.nullable(),
  /** False when no usage report gave this group: activity unknown, not "never". */
  activityKnown: z.boolean(),
});
export type Group = z.infer<typeof groupSchema>;

export const groupBundleSchema = z.object({ group: groupSchema });
export type GroupBundle = z.infer<typeof groupBundleSchema>;

export const groupBundle = (group: Group): GroupBundle => ({ group });
