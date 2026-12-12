// Teams policies module records (D-012, D-026): one stored item, the tenant's Teams settings as four
// PowerShell Get- commands give them. Microsoft Graph gives none of these settings with a read scope
// (teamsAppSettings holds app consent only; the tenant configuration API takes no delegated sign-in),
// so every setting comes from PowerShell. A null value: PowerShell gave none, or one this version
// does not know, so the setting is "Not available", never "fine".
import { z } from "zod";
import { PS_READ_STATES } from "../tenant/model";
import { AUTO_ADMIT, DOMAIN_SCOPES, STORAGE_KEYS, TRIAL_ACCESS } from "./names";

const flag = z.boolean().nullable();
const count = z.number().int().nonnegative().nullable();

/** Get-CsTeamsClientConfiguration -Identity Global. */
export const clientSchema = z.object({
  /** AllowGuestUser. */
  guestAccess: flag,
  /** AllowEmailIntoChannel, and the number of domains in RestrictedSenderList (0: any sender). */
  emailIntoChannel: flag,
  emailSenderDomains: count,
  /** The third-party storage providers that are on; null: a switch had no value. */
  cloudStorage: z.array(z.enum(STORAGE_KEYS)).max(STORAGE_KEYS.length).nullable(),
});
export type TeamsClient = z.infer<typeof clientSchema>;

/** Get-CsTenantFederationConfiguration: external access. */
export const federationSchema = z.object({
  /** AllowFederatedUsers: the main switch for external access. */
  federation: flag,
  /** AllowedDomains: every domain not blocked, or only listed domains. */
  allowedDomains: z.enum(DOMAIN_SCOPES).nullable(),
  /** The number of domains in BlockedDomains. */
  blockedDomains: count,
  /** AllowTeamsConsumer and AllowTeamsConsumerInbound: unmanaged Teams accounts. */
  consumer: flag,
  consumerInbound: flag,
  /** ExternalAccessWithTrialTenants. */
  trialTenants: z.enum(TRIAL_ACCESS).nullable(),
});
export type TeamsFederation = z.infer<typeof federationSchema>;

/** Get-CsTeamsMeetingPolicy -Identity Global: the org-wide default meeting policy. */
export const meetingSchema = z.object({
  anonymousJoin: flag,
  anonymousStart: flag,
  /** AutoAdmittedUsers: who bypasses the lobby. */
  lobbyBypass: z.enum(AUTO_ADMIT).nullable(),
  /** AllowPSTNUsersToBypassLobby. */
  dialInBypass: flag,
  /** AllowExternalParticipantGiveRequestControl. */
  externalControl: flag,
  cloudRecording: flag,
  /** NewMeetingRecordingExpirationDays; -1: recordings never expire. */
  recordingExpiryDays: z.number().int().nullable(),
});
export type TeamsMeeting = z.infer<typeof meetingSchema>;

/** Get-CsTeamsMessagingPolicy -Identity Global: the org-wide default messaging policy. */
export const messagingSchema = z.object({
  /** AllowSecurityEndUserReporting. */
  securityReporting: flag,
});
export type TeamsMessaging = z.infer<typeof messagingSchema>;

/** One command's result: read with its values, no session (D-026), or a PowerShell error. */
const part = <T extends z.ZodTypeAny>(values: T) => z.object({ state: z.enum(PS_READ_STATES), values: values.nullable() });

export const teamsSchema = z.object({
  id: z.string().max(64),
  title: z.string().max(256),
  client: part(clientSchema),
  federation: part(federationSchema),
  meeting: part(meetingSchema),
  messaging: part(messagingSchema),
});
export type Teams = z.infer<typeof teamsSchema>;

/** The four PowerShell sources of the item. */
export type TeamsSource = "client" | "federation" | "meeting" | "messaging";
export const TEAMS_SOURCES: readonly TeamsSource[] = ["client", "federation", "meeting", "messaging"];

/** The values of one source, by source. */
export interface TeamsValues {
  client: TeamsClient;
  federation: TeamsFederation;
  meeting: TeamsMeeting;
  messaging: TeamsMessaging;
}

export const teamsBundleSchema = z.object({ teams: teamsSchema });
export type TeamsBundle = z.infer<typeof teamsBundleSchema>;

/** The one item's id: a run holds one tenant. */
export const TEAMS_ITEM_ID = "teams-policies";
