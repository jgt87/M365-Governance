// The names the MicrosoftTeams PowerShell module gives its settings' values (D-026), the one home
// for them: the module stores, judges and shows them by these names. Names checked on Microsoft
// Learn (Set-CsTeamsMeetingPolicy, Set-CsTenantFederationConfiguration, Set-CsTeamsClientConfiguration),
// 2026-12-12. These are string properties, not enums, so their order carries no number.

/** AutoAdmittedUsers: who bypasses the meeting lobby. */
export type AutoAdmit =
  | "Everyone" | "EveryoneInSameAndFederatedCompany" | "EveryoneInCompany" | "EveryoneInCompanyExcludingGuests" | "InvitedUsers" | "OrganizerOnly";

/** The AutoAdmittedUsers names, from most open to most closed. */
export const AUTO_ADMIT: readonly [AutoAdmit, ...AutoAdmit[]] = [
  "Everyone", "EveryoneInSameAndFederatedCompany", "EveryoneInCompany", "EveryoneInCompanyExcludingGuests", "InvitedUsers", "OrganizerOnly",
];

/** The lobby setting that lets anyone in, also anonymous users. */
export const AUTO_ADMIT_ALL: AutoAdmit = AUTO_ADMIT[0];

/** ExternalAccessWithTrialTenants. */
export const TRIAL_ACCESS = ["Allowed", "Blocked"] as const;
export type TrialAccess = (typeof TRIAL_ACCESS)[number];

/** The value that blocks trial-only tenants. */
export const TRIAL_BLOCKED: TrialAccess = TRIAL_ACCESS[1];

/** The third-party cloud storage switches of Get-CsTeamsClientConfiguration, by provider. */
export const STORAGE_SWITCHES = {
  AllowDropBox: "Dropbox",
  AllowBox: "Box",
  AllowGoogleDrive: "Google Drive",
  AllowShareFile: "Citrix ShareFile",
  AllowEgnyte: "Egnyte",
} as const;
export type StorageSwitch = keyof typeof STORAGE_SWITCHES;
export const STORAGE_KEYS = ["AllowDropBox", "AllowBox", "AllowGoogleDrive", "AllowShareFile", "AllowEgnyte"] as const satisfies readonly StorageSwitch[];

/** How AllowedDomains reads: every domain not blocked (AllowAllKnownDomains), or only listed ones. */
export const DOMAIN_SCOPES = ["all", "listed"] as const;
export type DomainScope = (typeof DOMAIN_SCOPES)[number];
