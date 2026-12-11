// Tenant settings module records (D-015): one stored item is the tenant's SharePoint and OneDrive
// settings as Microsoft Graph gives them (GET /admin/sharepoint/settings). Only the settings the
// baseline compares are kept. A null value: Graph gave none, so the setting is unknown, never "fine".
import { z } from "zod";
import { LINK_PERMISSIONS, LINK_TYPES, SHARING_LEVELS, UNMANAGED_POLICIES } from "./psNames";

/** The most domains kept per allow or block list; the count stays exact up to this number. */
export const MAX_DOMAINS = 1000;

const flag = z.boolean().nullable();
const domains = z.array(z.string().max(256)).max(MAX_DOMAINS).nullable();

export const tenantSettingsSchema = z.object({
  /** sharingCapability: disabled, existingExternalUserSharingOnly, externalUserSharingOnly, externalUserAndGuestSharing. */
  sharingCapability: z.string().max(64).nullable(),
  /** sharingDomainRestrictionMode: none, allowList, blockList. */
  sharingDomainRestrictionMode: z.string().max(64).nullable(),
  sharingAllowedDomainList: domains,
  sharingBlockedDomainList: domains,
  isResharingByExternalUsersEnabled: flag,
  isRequireAcceptingUserToMatchInvitedUserEnabled: flag,
  isUnmanagedSyncAppForTenantRestricted: flag,
  isLegacyAuthProtocolsEnabled: flag,
  /** idleSessionSignOut.isEnabled and signOutAfterInSeconds; null: Graph gave no policy. */
  idleSessionSignOut: z.object({ isEnabled: flag, signOutAfterInSeconds: z.number().int().nullable() }).nullable(),
});
export type TenantSettings = z.infer<typeof tenantSettingsSchema>;

const days = z.number().int().nullable();
const sharing = z.enum(SHARING_LEVELS).nullable();

/**
 * The settings only PowerShell gives (Get-SPOTenant, D-026), by the names in psNames.ts; null:
 * PowerShell gave no value or one this version does not know ("Not available").
 */
export const tenantPsSettingsSchema = z.object({
  /** OneDriveSharingCapability. */
  oneDriveSharing: sharing,
  /** DefaultSharingLinkType. */
  defaultLinkType: z.enum(LINK_TYPES).nullable(),
  /** DefaultLinkPermission. */
  defaultLinkPermission: z.enum(LINK_PERMISSIONS).nullable(),
  /** RequireAnonymousLinksExpireInDays; 0 or less: Anyone links do not expire. */
  anyoneLinkExpiryDays: days,
  /** EmailAttestationRequired and EmailAttestationReAuthDays. */
  guestReauth: flag,
  guestReauthDays: days,
  /** ExternalUserExpirationRequired and ExternalUserExpireInDays. */
  guestExpiry: flag,
  guestExpiryDays: days,
  /** ConditionalAccessPolicy. */
  unmanagedDevices: z.enum(UNMANAGED_POLICIES).nullable(),
});
export type TenantPsSettings = z.infer<typeof tenantPsSettingsSchema>;

/** How the PowerShell settings were read: read, no session (D-026), or a PowerShell error. */
export const PS_READ_STATES = ["read", "notConnected", "notReadable"] as const;

export const tenantPsSchema = z.object({ state: z.enum(PS_READ_STATES), settings: tenantPsSettingsSchema.nullable() });
export type TenantPs = z.infer<typeof tenantPsSchema>;

/** No PowerShell session: what a run without one stores, and how runs before D-026 read. */
export const PS_NOT_READ: TenantPs = { state: "notConnected", settings: null };

export const tenantSchema = z.object({
  id: z.string().max(64),
  title: z.string().max(256),
  /** False when Graph refused the settings: every Graph setting is "Not readable", no finding. */
  readable: z.boolean(),
  readError: z.string().max(1000).nullable(),
  settings: tenantSettingsSchema,
  /** The PowerShell settings; absent in runs before D-026 (read as not connected). */
  ps: tenantPsSchema.optional(),
});
export type Tenant = z.infer<typeof tenantSchema>;

export const tenantBundleSchema = z.object({ tenant: tenantSchema });
export type TenantBundle = z.infer<typeof tenantBundleSchema>;

/** The one item's id: a run holds one tenant. */
export const TENANT_ITEM_ID = "sharepoint-settings";

/** Settings with no value: what a refused read stores. */
export const NO_SETTINGS: TenantSettings = {
  sharingCapability: null, sharingDomainRestrictionMode: null, sharingAllowedDomainList: null, sharingBlockedDomainList: null,
  isResharingByExternalUsersEnabled: null, isRequireAcceptingUserToMatchInvitedUserEnabled: null, isUnmanagedSyncAppForTenantRestricted: null,
  isLegacyAuthProtocolsEnabled: null, idleSessionSignOut: null,
};
