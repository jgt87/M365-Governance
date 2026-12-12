// The Teams settings from PowerShell (D-012, D-026): four Get- commands through the session's
// reader, each parsed with a schema. A value is kept only when it has the type and, for a name, a
// name this version knows; anything else becomes null ("Not available"), never a value that reads
// as safe. Each command stands alone: one that fails leaves the others read. Properties checked on
// Microsoft Learn (the MicrosoftTeams module reference), 2026-12-12; the text form of AllowedDomains
// needs a live probe (see domainScope).
import { z } from "zod";
import type { CollectError } from "../../../shared/model";
import type { TeamsClient, TeamsFederation, TeamsMeeting, TeamsMessaging, TeamsSource, TeamsValues } from "../../../shared/modules/teams/model";
import { TEAMS_ITEM_ID } from "../../../shared/modules/teams/model";
import { PS_NOT_READ } from "../../../shared/modules/tenant/model";
import { AUTO_ADMIT, STORAGE_KEYS, TRIAL_ACCESS, type DomainScope } from "../../../shared/modules/teams/names";
import { PS_UNREADABLE_NOTE } from "../../../shared/modules/teams/words";
import { PsError, type PsCommand, type PsReader } from "../../powershell/types";
import { errorMessage } from "../collector";
import { enumName, psValue, single } from "../tenant/psTenant";

const flag = z.boolean().nullish().catch(null);
const int = z.number().int().nullish().catch(null);
const loose = z.unknown();
/** The longest RestrictedSenderList taken (semicolon-separated domains); a longer one reads as no value. */
const MAX_SENDER_LIST = 65_536;

const clientRaw = z.object({
  AllowGuestUser: flag,
  AllowEmailIntoChannel: flag,
  RestrictedSenderList: z.string().max(MAX_SENDER_LIST).nullish().catch(null),
  ...Object.fromEntries(STORAGE_KEYS.map((k) => [k, flag])),
});
const federationRaw = z.object({
  AllowFederatedUsers: flag, AllowedDomains: loose, BlockedDomains: loose,
  AllowTeamsConsumer: flag, AllowTeamsConsumerInbound: flag, ExternalAccessWithTrialTenants: psValue,
});
const meetingRaw = z.object({
  AllowAnonymousUsersToJoinMeeting: flag, AllowAnonymousUsersToStartMeeting: flag, AutoAdmittedUsers: psValue,
  AllowPSTNUsersToBypassLobby: flag, AllowExternalParticipantGiveRequestControl: flag, AllowCloudRecording: flag,
  NewMeetingRecordingExpirationDays: int,
});
const messagingRaw = z.object({ AllowSecurityEndUserReporting: flag });

/** The domains in RestrictedSenderList, a semicolon-separated string; null: no value. */
export function senderDomains(list: string | null | undefined): number | null {
  if (list === null || list === undefined) return null;
  return list.split(";").filter((d) => d.trim().length > 0).length;
}

function toClient(raw: z.infer<typeof clientRaw>): TeamsClient {
  const storage = raw as Record<string, boolean | null | undefined>;
  const unknown = STORAGE_KEYS.some((k) => typeof storage[k] !== "boolean");
  return {
    guestAccess: raw.AllowGuestUser ?? null,
    emailIntoChannel: raw.AllowEmailIntoChannel ?? null,
    emailSenderDomains: senderDomains(raw.RestrictedSenderList),
    cloudStorage: unknown ? null : STORAGE_KEYS.filter((k) => storage[k] === true),
  };
}

const ALL_DOMAINS = /AllowAllKnownDomains/i;
const LISTED = /AllowList|Domain/i;

/**
 * AllowedDomains is an object (AllowAllKnownDomains, or an AllowList of domains), which the host
 * writes as its text form. Which text each gives is not documented, so both its name and a JSON
 * form are taken: a name with AllowAllKnownDomains is "all", a list or a domain list is "listed",
 * anything else null. Needs a live probe.
 */
export function domainScope(v: unknown): DomainScope | null {
  if (Array.isArray(v)) return "listed";
  const text = typeof v === "string" ? v : v !== null && typeof v === "object" ? JSON.stringify(v) : "";
  if (ALL_DOMAINS.test(text)) return "all";
  return LISTED.test(text) ? "listed" : null;
}

/** BlockedDomains: a list; null when it is not one. */
const listCount = (v: unknown): number | null => (Array.isArray(v) ? v.length : null);

function toFederation(raw: z.infer<typeof federationRaw>): TeamsFederation {
  return {
    federation: raw.AllowFederatedUsers ?? null,
    allowedDomains: domainScope(raw.AllowedDomains),
    blockedDomains: listCount(raw.BlockedDomains),
    consumer: raw.AllowTeamsConsumer ?? null,
    consumerInbound: raw.AllowTeamsConsumerInbound ?? null,
    // An enum whose numbers are not documented: only its name is taken.
    trialTenants: enumName(TRIAL_ACCESS, raw.ExternalAccessWithTrialTenants, 0),
  };
}

function toMeeting(raw: z.infer<typeof meetingRaw>): TeamsMeeting {
  return {
    anonymousJoin: raw.AllowAnonymousUsersToJoinMeeting ?? null,
    anonymousStart: raw.AllowAnonymousUsersToStartMeeting ?? null,
    lobbyBypass: enumName(AUTO_ADMIT, raw.AutoAdmittedUsers, 0),
    dialInBypass: raw.AllowPSTNUsersToBypassLobby ?? null,
    externalControl: raw.AllowExternalParticipantGiveRequestControl ?? null,
    cloudRecording: raw.AllowCloudRecording ?? null,
    recordingExpiryDays: raw.NewMeetingRecordingExpirationDays ?? null,
  };
}

const toMessaging = (raw: z.infer<typeof messagingRaw>): TeamsMessaging => ({ securityReporting: raw.AllowSecurityEndUserReporting ?? null });

/** Per source: its command (fixed parameters live in the allow-list) and how its reply becomes values. */
export const TEAMS_READS: { [S in TeamsSource]: { command: PsCommand; parse: (body: unknown) => TeamsValues[S] } } = {
  client: { command: "Get-CsTeamsClientConfiguration", parse: (b) => toClient(clientRaw.parse(single(b))) },
  federation: { command: "Get-CsTenantFederationConfiguration", parse: (b) => toFederation(federationRaw.parse(single(b))) },
  meeting: { command: "Get-CsTeamsMeetingPolicy", parse: (b) => toMeeting(meetingRaw.parse(single(b))) },
  messaging: { command: "Get-CsTeamsMessagingPolicy", parse: (b) => toMessaging(messagingRaw.parse(single(b))) },
};

export interface PartRead<T> {
  part: { state: "read" | "notConnected" | "notReadable"; values: T | null };
  error: CollectError | null;
}

/** No session: the same state the tenant module stores (D-026). */
const NOT_CONNECTED = { part: { state: PS_NOT_READ.state, values: null }, error: null };

/** One source: read, not connected (no note: a status, D-026), or not readable with a run note. */
export async function readSource<S extends TeamsSource>(ps: PsReader, source: S): Promise<PartRead<TeamsValues[S]>> {
  const { command, parse } = TEAMS_READS[source];
  if (!ps.canRead(command)) return NOT_CONNECTED;
  try {
    return { part: { state: "read", values: parse(await ps.get(command)) }, error: null };
  } catch (err) {
    if (err instanceof PsError && err.kind === "notConnected") return NOT_CONNECTED;
    const message = `${PS_UNREADABLE_NOTE} ${command}: ${errorMessage(err)}`;
    return { part: { state: "notReadable", values: null }, error: { module: "teams", itemId: TEAMS_ITEM_ID, step: command, message } };
  }
}
