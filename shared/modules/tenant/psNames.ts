// The names PowerShell's SharePoint Online module gives its settings' values (D-026), the one home
// for them: the tenant and SharePoint modules store them, judge them and show them by these names.
// Each list is in the enum's number order, as Windows PowerShell 5.1 writes an enum as its number.
// Names checked on Microsoft Learn (Set-SPOTenant, Set-SPOSite), 2026-12-11.

/**
 * The external sharing levels in Graph's form (`externalUserSharingOnly`), closed to open; the
 * PowerShell names are the same with a capital first letter. One form for both sources, so one word
 * table and one order serve the tenant and its sites.
 */
export const SHARING_LEVELS = ["disabled", "existingExternalUserSharingOnly", "externalUserSharingOnly", "externalUserAndGuestSharing"] as const;
export type SharingLevel = (typeof SHARING_LEVELS)[number];

/** The sharing level that allows Anyone links. */
export const ANYONE_SHARING: SharingLevel = SHARING_LEVELS[3];

/** SharingCapabilities by enum number: Disabled, ExternalUserSharingOnly, ExternalUserAndGuestSharing, ExistingExternalUserSharingOnly. */
export const SHARING_BY_NUMBER: readonly SharingLevel[] = [0, 2, 3, 1].map((i) => SHARING_LEVELS[i]!);

/** SharingLinkType: the default link type. */
export const LINK_TYPES = ["None", "Direct", "Internal", "AnonymousAccess"] as const;
export type LinkType = (typeof LINK_TYPES)[number];

/** SharingPermissionType: the default link permission. */
export const LINK_PERMISSIONS = ["None", "View", "Edit"] as const;
export type LinkPermission = (typeof LINK_PERMISSIONS)[number];

/** SPOConditionalAccessPolicyType: access from unmanaged devices. The number of the last is not checked: only its name is taken. */
export const UNMANAGED_POLICIES = ["AllowFullAccess", "AllowLimitedAccess", "BlockAccess", "AuthenticationContext"] as const;
export type UnmanagedPolicy = (typeof UNMANAGED_POLICIES)[number];
export const UNMANAGED_NUMBERED = 3;

/** A site's LockState (a string property, not an enum). */
export const LOCK_STATES = ["Unlock", "NoAccess", "ReadOnly"] as const;
export type LockState = (typeof LOCK_STATES)[number];
