// Tenant settings module wording, shown by the server (rows, CSV) and the dashboard. "Not
// available" is the Licenses module's word; "Not readable" is the common readability word.
import { READABILITY_WORD } from "../../words";
import { NOT_AVAILABLE, PS_NOT_CONNECTED } from "../licenses/words";
import { SCOPE_WORD } from "../sharepoint/words";
import { LINK_PERMISSIONS, type LinkPermission, type LinkType, type UnmanagedPolicy } from "./psNames";

export { NOT_AVAILABLE, PS_NOT_CONNECTED };

/** The module's title and its one view's title. */
export const TENANT_TITLE = "Tenant settings";

/** The one item: the SharePoint and OneDrive settings of the tenant. */
export const TENANT_ITEM_TITLE = "SharePoint and OneDrive";

/** What the item is, as a noun and as a column label. */
export const TENANT_NOUN = "tenant";
export const TENANT_LABEL = "Tenant";

/** Nouns counted in the interface ("14 settings"); formatCount adds the plural. */
export const SETTING_NOUN = "setting";

/** A switch as Graph gives it. */
export const SWITCH_WORD = { on: "On", off: "Off" } as const;

/** How one setting compares with the baseline. */
export const STATUS_WORD = {
  meets: "Meets baseline",
  differs: "Differs from baseline",
  /** Graph gave no value, or one this version does not know: unknown, never "fine". */
  unknown: NOT_AVAILABLE,
  /** A setting only PowerShell gives, and no PowerShell session was connected (D-026). */
  notConnected: PS_NOT_CONNECTED,
  /** The settings could not be read at all (permission or role, or a PowerShell error). */
  unreadable: READABILITY_WORD.none,
} as const;
export type SettingStatus = keyof typeof STATUS_WORD;

/** The external sharing levels as the SharePoint admin center names them. */
export const SHARING_WORD: Record<string, string> = {
  disabled: "Only people in the organization",
  existingExternalUserSharingOnly: "Existing guests",
  externalUserSharingOnly: "New and existing guests",
  externalUserAndGuestSharing: "Anyone",
};

/** The default sharing link types (SharingLinkType), in the admin center's words; "None" has none (not judged). */
export const LINK_TYPE_WORD = { Direct: SCOPE_WORD.users, Internal: "Only people in the organization", AnonymousAccess: "Anyone with the link" } satisfies Partial<Record<LinkType, string>>;

/** The default link permissions (SharingPermissionType): the admin center uses PowerShell's names. */
export const LINK_PERMISSION_WORD = { View: LINK_PERMISSIONS[1], Edit: LINK_PERMISSIONS[2] } satisfies Partial<Record<LinkPermission, string>>;

/** Access from unmanaged devices (ConditionalAccessPolicy). */
export const UNMANAGED_WORD: Record<UnmanagedPolicy, string> = {
  AllowFullAccess: "Allow full access",
  AllowLimitedAccess: "Allow limited, web-only access",
  BlockAccess: "Block access",
  AuthenticationContext: "Use an authentication context",
};

/** The domain restriction modes. */
export const DOMAIN_MODE_WORD: Record<string, string> = { none: "No limit", allowList: "Allow list", blockList: "Block list" };

/** The run note when Graph refuses the settings. */
export const PS_UNREADABLE_NOTE = "SharePoint tenant settings from PowerShell not readable (Get-SPOTenant); the settings that need PowerShell show Not readable:";

export const UNREADABLE_NOTE =
  "SharePoint tenant settings not readable: they need the permission SharePointTenantSettings.Read.All and the role Global Reader or SharePoint Administrator. Every setting shows Not readable.";
