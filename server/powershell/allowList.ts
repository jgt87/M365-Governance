// The allow-list of the PowerShell session (D-012, D-026): per module its host, its module, its
// Connect- and Disconnect- command; per read its Get- command, the parameters it takes and the
// properties it returns. Nothing else runs. The host script (psHost.ps1) holds its own copy of this
// table as JSON and checks every request again; a test keeps the two equal.
import { STORAGE_KEYS } from "../../shared/modules/teams/names";
import { PS_COMMANDS, PS_MODULES, PsError, type PsArg, type PsCommand, type PsModule } from "./types";

/** A parameter the server may pass: its type, and the values or the pattern a value must match. */
export interface PsParam {
  type: "string" | "number" | "boolean";
  /** A .NET and JavaScript regular expression the whole value must match. */
  pattern?: string;
  values?: PsArg[];
}

/** A command with parameters fixed in the code, and parameters the server fills in. */
export interface PsCall {
  name: string;
  fixed?: Record<string, PsArg>;
  params?: Record<string, PsParam>;
}

export interface PsModuleEntry {
  /** The name for Import-Module. */
  import: string;
  connect: PsCall;
  disconnect: PsCall;
  /** A Get- command, no parameters, that names the account that signed in; null: none. */
  account: { name: string; property: string } | null;
}

export interface PsCommandEntry extends PsCall {
  module: PsModule;
  /** The properties the reply holds, in this order (Select-Object). */
  select: string[];
}

export interface PsAllowList {
  modules: Record<PsModule, PsModuleEntry>;
  commands: Record<PsCommand, PsCommandEntry>;
}

/**
 * The PowerShell program per module; modules with the same program share one process. design:
 * Windows PowerShell 5.1 for all: the SharePoint module runs natively only there,
 * ExchangeOnlineManagement runs in 5.1 in every version (in PowerShell 7 the newest needs 7.6), and
 * MicrosoftTeams supports 5.1 (with .NET Framework 4.7.2) as well as PowerShell 7.2 and later.
 * Change it here only.
 */
const WINDOWS_POWERSHELL = "powershell.exe";
export const PS_HOSTS: Record<PsModule, string> = {
  sharepoint: WINDOWS_POWERSHELL,
  exchange: WINDOWS_POWERSHELL,
  teams: WINDOWS_POWERSHELL,
};

/** The SharePoint admin address; the tenant part comes from the tenant's SharePoint host. */
const ADMIN_URL = "^https://[a-z0-9-]+-admin\\.sharepoint\\.com$";
// .example: the demo tenant (a reserved domain that never resolves).
const SITE_URL = "^https://[A-Za-z0-9-]+\\.sharepoint\\.(com|example)(/\\S*)?$";
/** The Identity of the tenant-wide Teams configuration and of the org-wide default policies. */
const GLOBAL = "Global";
const TENANT_GUID = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";

export const ALLOW_LIST: PsAllowList = {
  modules: {
    sharepoint: {
      import: "Microsoft.Online.SharePoint.PowerShell",
      connect: { name: "Connect-SPOService", params: { Url: { type: "string", pattern: ADMIN_URL } } },
      disconnect: { name: "Disconnect-SPOService" },
      account: null,
    },
    exchange: {
      import: "ExchangeOnlineManagement",
      connect: { name: "Connect-ExchangeOnline", fixed: { ShowBanner: false } },
      disconnect: { name: "Disconnect-ExchangeOnline", fixed: { Confirm: false } },
      account: { name: "Get-ConnectionInformation", property: "UserPrincipalName" },
    },
    // LogLevel None: the module writes no sign-in log file of its own. No Get- command names the
    // account that signed in.
    teams: {
      import: "MicrosoftTeams",
      // TenantId: the tenant ID of Settings, Tenant (D-027), so the sign-in goes to that tenant.
      connect: { name: "Connect-MicrosoftTeams", fixed: { LogLevel: "None" }, params: { TenantId: { type: "string", pattern: TENANT_GUID } } },
      disconnect: { name: "Disconnect-MicrosoftTeams" },
      account: null,
    },
  },
  commands: {
    "Get-SPOTenant": {
      name: "Get-SPOTenant",
      module: "sharepoint",
      select: [
        "SharingCapability", "OneDriveSharingCapability", "DefaultSharingLinkType", "DefaultLinkPermission",
        "RequireAnonymousLinksExpireInDays", "EmailAttestationRequired", "EmailAttestationReAuthDays",
        "ExternalUserExpirationRequired", "ExternalUserExpireInDays", "ConditionalAccessPolicy",
      ],
    },
    "Get-SPOSite": {
      name: "Get-SPOSite",
      module: "sharepoint",
      params: {
        Identity: { type: "string", pattern: SITE_URL },
        Limit: { type: "string", values: ["All"] },
        IncludePersonalSite: { type: "boolean" },
      },
      select: ["Url", "SharingCapability", "ConditionalAccessPolicy", "LockState", "RestrictedAccessControl"],
    },
    "Get-EXOMailbox": {
      name: "Get-EXOMailbox",
      module: "exchange",
      params: {
        RecipientTypeDetails: { type: "string", values: ["SharedMailbox"] },
        ResultSize: { type: "string", values: ["Unlimited"] },
      },
      select: ["UserPrincipalName", "RecipientTypeDetails", "ExternalDirectoryObjectId"],
    },
    // The Teams reads (shared/modules/teams): the tenant-wide configurations and the Global
    // (org-wide default) policies. Get-CsTenantFederationConfiguration takes no Identity without
    // a Tenant, and returns the one configuration of the tenant.
    "Get-CsTeamsClientConfiguration": {
      name: "Get-CsTeamsClientConfiguration",
      module: "teams",
      fixed: { Identity: GLOBAL },
      select: ["AllowGuestUser", "AllowEmailIntoChannel", "RestrictedSenderList", ...STORAGE_KEYS],
    },
    "Get-CsTenantFederationConfiguration": {
      name: "Get-CsTenantFederationConfiguration",
      module: "teams",
      select: ["AllowFederatedUsers", "AllowedDomains", "BlockedDomains", "AllowTeamsConsumer", "AllowTeamsConsumerInbound", "ExternalAccessWithTrialTenants"],
    },
    "Get-CsTeamsMeetingPolicy": {
      name: "Get-CsTeamsMeetingPolicy",
      module: "teams",
      fixed: { Identity: GLOBAL },
      select: [
        "AllowAnonymousUsersToJoinMeeting", "AllowAnonymousUsersToStartMeeting", "AutoAdmittedUsers", "AllowPSTNUsersToBypassLobby",
        "AllowExternalParticipantGiveRequestControl", "AllowCloudRecording", "NewMeetingRecordingExpirationDays",
      ],
    },
    "Get-CsTeamsMessagingPolicy": {
      name: "Get-CsTeamsMessagingPolicy",
      module: "teams",
      fixed: { Identity: GLOBAL },
      select: ["AllowSecurityEndUserReporting"],
    },
  },
};

/** The verbs the session runs; every other verb is refused (D-026). */
export const PS_VERBS = ["Connect", "Disconnect", "Get"] as const;

const verbOf = (name: string): string => name.split("-")[0] ?? "";

/** What breaks the rules in a list: a wrong verb, a command not in PS_COMMANDS, a key that differs from its name. */
export function allowListProblems(list: PsAllowList): string[] {
  const out: string[] = [];
  const expect = (name: string, verb: string) => {
    if (verbOf(name) !== verb || !/^[A-Za-z]+-[A-Za-z]+$/.test(name)) out.push(`${name}: must be a ${verb}- command`);
  };
  for (const m of Object.values(list.modules)) {
    expect(m.connect.name, "Connect");
    expect(m.disconnect.name, "Disconnect");
    if (m.account) expect(m.account.name, "Get");
  }
  for (const [key, c] of Object.entries(list.commands)) {
    expect(c.name, "Get");
    if (key !== c.name) out.push(`${key}: key differs from the command ${c.name}`);
  }
  return [...out, ...coverageProblems(list)];
}

/** Commands outside PS_COMMANDS, commands missing from the list, modules outside PS_MODULES. */
function coverageProblems(list: PsAllowList): string[] {
  const named = Object.keys(list.commands);
  return [
    ...named.filter((k) => !(PS_COMMANDS as readonly string[]).includes(k)).map((k) => `${k}: not in PS_COMMANDS`),
    ...PS_COMMANDS.filter((k) => !named.includes(k)).map((k) => `${k}: missing from the allow-list`),
    ...Object.keys(list.modules).filter((k) => !(PS_MODULES as readonly string[]).includes(k)).map((k) => `${k}: not in PS_MODULES`),
  ];
}

function checkValue(name: string, spec: PsParam, value: unknown): void {
  const ok =
    typeof value === spec.type &&
    (spec.pattern === undefined || new RegExp(spec.pattern).test(String(value))) &&
    (spec.values === undefined || spec.values.includes(value as PsArg));
  if (!ok) throw new PsError("refused", `The value of ${name} is not allowed.`);
}

/** The arguments, when every name and value fits the call's parameters; else PsError("refused"). */
export function checkArgs(call: PsCall, args: Record<string, unknown> = {}): Record<string, PsArg> {
  for (const [name, value] of Object.entries(args)) {
    const spec = call.params?.[name];
    if (!spec || !Object.hasOwn(call.params!, name)) throw new PsError("refused", `${call.name} does not take the parameter ${name}.`);
    checkValue(name, spec, value);
  }
  return args as Record<string, PsArg>;
}

/** The command's entry, or PsError("refused") for a name not on the list. */
export function commandEntry(command: string): PsCommandEntry {
  if (!(PS_COMMANDS as readonly string[]).includes(command)) throw new PsError("refused", `${command} is not on the allow-list.`);
  return ALLOW_LIST.commands[command as PsCommand];
}

/** The command that installs the module for the current user, in Windows PowerShell 5.1. */
export const installCommand = (module: PsModule): string => `Install-Module -Name ${ALLOW_LIST.modules[module].import} -Scope CurrentUser`;

/** The SharePoint admin address for a SharePoint host such as contoso.sharepoint.com. */
export function adminUrlFor(host: string): string {
  const m = /^([a-z0-9-]+)\.sharepoint\.com$/i.exec(host);
  if (!m) throw new PsError("refused", "The SharePoint host is not a sharepoint.com address.");
  const url = `https://${m[1]!.toLowerCase()}-admin.sharepoint.com`;
  checkValue("Url", ALLOW_LIST.modules.sharepoint.connect.params!.Url!, url);
  return url;
}
