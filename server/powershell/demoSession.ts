// The PowerShell session in demo mode: every module connected with an invented account, and reads
// that return invented data shaped like the real commands' output. Nothing starts PowerShell.
// Requests pass the same allow-list as the real session.
import { demoTenant } from "../../shared/modules/sharepoint/demo";
import { AUTO_ADMIT, STORAGE_KEYS, TRIAL_BLOCKED } from "../../shared/modules/teams/names";
import { PS_ENUM } from "../modules/tenant/psTenant";
import { checkArgs, commandEntry, installCommand } from "./allowList";
import type { PsControl } from "./session";
import { PS_MODULES, type PsArg, type PsCommand, type PsControlStatus } from "./types";

const ACCOUNT = "admin@demo-tenant.example";

// Enum values by name, as the host script writes them; the names are the module's own (PS_ENUM).
const [, , ANYONE] = PS_ENUM.sharing;
const [, , , ANYONE_LINK] = PS_ENUM.linkType;
const [, , EDIT] = PS_ENUM.linkPermission;
const [FULL] = PS_ENUM.unmanaged;

const TENANT = {
  SharingCapability: ANYONE,
  OneDriveSharingCapability: ANYONE,
  DefaultSharingLinkType: ANYONE_LINK,
  DefaultLinkPermission: EDIT,
  RequireAnonymousLinksExpireInDays: -1,
  EmailAttestationRequired: false,
  EmailAttestationReAuthDays: 30,
  ExternalUserExpirationRequired: false,
  ExternalUserExpireInDays: 60,
  ConditionalAccessPolicy: FULL,
};

/** A sharing level in Graph's form (`externalUserSharingOnly`) as the cmdlet names it. */
const sharingEnum = (v: string | null | undefined): string | null => PS_ENUM.sharing.find((n) => n.toLowerCase() === v?.toLowerCase()) ?? null;

/** Get-SPOSite rows for the demo tenant's sites, from the same facts the demo run holds. */
function demoSites(): Record<string, unknown>[] {
  const t = demoTenant();
  return t.sites.map((s) => {
    const p = t.ps?.[s.id];
    return { Url: s.url, SharingCapability: sharingEnum(p?.sharing), ConditionalAccessPolicy: p?.unmanagedDevices ?? null, LockState: p?.lockState ?? null, RestrictedAccessControl: p?.restricted ?? null };
  });
}
let sitesCache: Record<string, unknown>[] | null = null;

const MAILBOXES = [
  { UserPrincipalName: "info@demo-tenant.example", RecipientTypeDetails: "SharedMailbox", ExternalDirectoryObjectId: "0d6c1a52-6a4e-4f0e-9a51-1f2b3c4d5e61" },
  { UserPrincipalName: "sales@demo-tenant.example", RecipientTypeDetails: "SharedMailbox", ExternalDirectoryObjectId: "1e7d2b63-7b5f-4a1f-8b62-2a3c4d5e6f72" },
  { UserPrincipalName: "support@demo-tenant.example", RecipientTypeDetails: "SharedMailbox", ExternalDirectoryObjectId: "2f8e3c74-8c6a-4b2a-9c73-3b4d5e6f7a83" },
];

function sites(args: Record<string, PsArg>): object[] {
  const all = (sitesCache ??= demoSites());
  const id = args.Identity;
  if (typeof id !== "string") return all;
  const site = all.find((s) => s.Url === id);
  return [site ?? { ...all[0]!, Url: id }];
}

/** The Teams reads as the host writes them: AllowedDomains and BlockedDomains as text (psHost.ps1 ConvertTo-Plain). */
const TEAMS_CLIENT = { AllowGuestUser: true, AllowEmailIntoChannel: true, RestrictedSenderList: "", ...Object.fromEntries(STORAGE_KEYS.map((k, i) => [k, i === 0])) };
const TEAMS_FEDERATION = {
  AllowFederatedUsers: true, AllowedDomains: "AllowAllKnownDomains", BlockedDomains: ["Domain=blocked.example"],
  AllowTeamsConsumer: true, AllowTeamsConsumerInbound: false, ExternalAccessWithTrialTenants: TRIAL_BLOCKED,
};
const TEAMS_MEETING = {
  AllowAnonymousUsersToJoinMeeting: true, AllowAnonymousUsersToStartMeeting: false, AutoAdmittedUsers: AUTO_ADMIT[3],
  AllowPSTNUsersToBypassLobby: false, AllowExternalParticipantGiveRequestControl: false, AllowCloudRecording: true, NewMeetingRecordingExpirationDays: 120,
};

const READS: Record<PsCommand, (args: Record<string, PsArg>) => object[]> = {
  "Get-SPOTenant": () => [TENANT],
  "Get-SPOSite": sites,
  "Get-EXOMailbox": () => MAILBOXES,
  "Get-CsTeamsClientConfiguration": () => [TEAMS_CLIENT],
  "Get-CsTenantFederationConfiguration": () => [TEAMS_FEDERATION],
  "Get-CsTeamsMeetingPolicy": () => [TEAMS_MEETING],
  "Get-CsTeamsMessagingPolicy": () => [{ AllowSecurityEndUserReporting: true }],
};

const STATUS: PsControlStatus = {
  state: "connected",
  connected: PS_MODULES.map((module) => ({ module, account: ACCOUNT })),
  why: null,
  modules: PS_MODULES.map((module) => ({ module, installed: true, install: installCommand(module), why: null })),
  checking: false,
};

export function demoPsSession(): PsControl {
  return {
    status: () => STATUS,
    canRead: (command) => Boolean(commandEntry(command)),
    get: async (command, args = {}) => READS[command](checkArgs(commandEntry(command), args)),
    connect: async () => STATUS,
    disconnect: async () => STATUS,
    check: async () => STATUS,
    stop: () => undefined,
  };
}
