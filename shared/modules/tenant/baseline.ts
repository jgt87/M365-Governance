// The recommended baseline for the SharePoint and OneDrive tenant settings: one table, one entry
// per setting, with the recommended value, the risk level when the tenant differs, why, and what
// to change. A setting Microsoft Graph does not give has `ps` instead of `read`: PowerShell's
// Get-SPOTenant gives it (D-012, D-026); without a session it shows PS_NOT_CONNECTED, never "fine". Pure.
import { formatCount } from "../../format";
import type { RiskLevel } from "../../model";
import type { TenantPsSettings, TenantSettings } from "./model";
import { ANYONE_SHARING, LINK_PERMISSIONS, SHARING_LEVELS } from "./psNames";
import { DOMAIN_MODE_WORD, LINK_PERMISSION_WORD, LINK_TYPE_WORD, SHARING_WORD, SWITCH_WORD, UNMANAGED_WORD } from "./words";

/** One compared value: its text, and whether it meets the baseline (null: cannot be judged). */
export interface Reading {
  value: string;
  ok: boolean | null;
}

export interface BaselineSetting {
  /** The setting as the SharePoint admin center names it. */
  setting: string;
  recommended: string;
  /** The finding's level when the tenant differs. */
  level: RiskLevel;
  /** The finding's title. */
  title: string;
  why: string;
  /** What to change, and where. */
  change: string;
  /** The value from Graph's settings; null: Graph gave no value. None: Graph does not give it. */
  read?: (s: TenantSettings) => Reading | null;
  /** The value from PowerShell's settings (Get-SPOTenant), for a setting Graph does not give; null: no value. */
  ps?: (p: TenantPsSettings, s: TenantSettings) => Reading | null;
}

const ADMIN_SHARING = "SharePoint admin center, Policies, Sharing";

/** External sharing is off: settings about guests cannot open anything. */
const noExternal = (s: TenantSettings) => s.sharingCapability === "disabled";

const onOff = (v: boolean) => (v ? SWITCH_WORD.on : SWITCH_WORD.off);

/** A switch whose recommended state is `want`; it also meets the baseline when sharing is off and `guests` says it is about guests. */
function readSwitch(v: boolean | null, want: boolean, s: TenantSettings, guests: boolean): Reading | null {
  if (v === null) return null;
  return { value: onOff(v), ok: v === want || (guests && noExternal(s)) };
}

export { ANYONE_SHARING, SHARING_LEVELS };

/** A sharing level's place, closed to open; -1: a level this version does not know. */
export const sharingRank = (v: string | null): number => (v === null ? -1 : (SHARING_LEVELS as readonly string[]).indexOf(v));

function sharingReading(v: string | null): Reading | null {
  if (v === null) return null;
  const word = SHARING_WORD[v];
  return { value: word ?? v, ok: word === undefined ? null : v !== ANYONE_SHARING };
}

const readSharing = (s: TenantSettings) => sharingReading(s.sharingCapability);

/** A value from a word table; a value without a word ("None") is shown as it is and not judged. */
function named<T extends string>(v: T | null, words: Partial<Record<T, string>>, good: readonly T[]): Reading | null {
  if (v === null) return null;
  const word = words[v];
  return { value: word ?? v, ok: word === undefined ? null : good.includes(v) };
}

/** Anyone links cannot be made: SharePoint (and so OneDrive) sharing is known and below Anyone. */
const noAnyone = (s: TenantSettings) => s.sharingCapability !== null && sharingRank(s.sharingCapability) >= 0 && s.sharingCapability !== ANYONE_SHARING;

const ANYONE_DAYS = 30;
const REAUTH_DAYS = 30;
const GUEST_DAYS = 90;

function readAnyoneExpiry(p: TenantPsSettings, s: TenantSettings): Reading | null {
  const d = p.anyoneLinkExpiryDays;
  if (d === null) return null;
  const value = d > 0 ? `After ${formatCount(d, "day")}` : "Never";
  return { value, ok: (d > 0 && d <= ANYONE_DAYS) || noAnyone(s) };
}

/** A switch with a number of days, met when on with `max` days or fewer, or when sharing is off. */
function readDays(on: boolean | null, d: number | null, max: number, s: TenantSettings): Reading | null {
  if (on === null) return null;
  const value = on && d !== null ? `${SWITCH_WORD.on}, after ${formatCount(d, "day")}` : onOff(on);
  return { value, ok: (on && d !== null && d > 0 && d <= max) || noExternal(s) };
}

/** The domain list each restriction mode uses. */
const DOMAIN_LIST: Record<string, (s: TenantSettings) => string[] | null> = {
  allowList: (s) => s.sharingAllowedDomainList,
  blockList: (s) => s.sharingBlockedDomainList,
};

function readDomains(s: TenantSettings): Reading | null {
  const mode = s.sharingDomainRestrictionMode;
  if (mode === null) return null;
  const word = DOMAIN_MODE_WORD[mode];
  if (word === undefined) return { value: mode, ok: null };
  const list = DOMAIN_LIST[mode]?.(s);
  return { value: list ? `${word} (${formatCount(list.length, "domain")})` : word, ok: mode !== "none" || noExternal(s) };
}

function readIdle(s: TenantSettings): Reading | null {
  const on = s.idleSessionSignOut?.isEnabled ?? null;
  if (on === null) return null;
  const after = s.idleSessionSignOut?.signOutAfterInSeconds ?? null;
  const value = on && after !== null ? `${SWITCH_WORD.on}, after ${Math.round(after / 60)} minutes` : onOff(on);
  return { value, ok: on };
}

export const BASELINE = {
  sharing: {
    setting: "SharePoint external sharing", recommended: SHARING_WORD.externalUserSharingOnly + " or stricter", level: "high",
    title: "Anyone links allowed in SharePoint",
    why: "People can share files and folders with links that need no sign-in, so anyone who gets the link can open the content.",
    change: `${ADMIN_SHARING}: set SharePoint to "${SHARING_WORD.externalUserSharingOnly}" or stricter.`,
    read: readSharing,
  },
  oneDriveSharing: {
    setting: "OneDrive external sharing", recommended: SHARING_WORD.externalUserSharingOnly + " or stricter", level: "high",
    title: "Anyone links allowed in OneDrive",
    why: "People can share their own files with links that need no sign-in.",
    change: `${ADMIN_SHARING}: set OneDrive to "${SHARING_WORD.externalUserSharingOnly}" or stricter.`,
    ps: (p) => sharingReading(p.oneDriveSharing),
  },
  defaultLinkType: {
    setting: "Default sharing link type", recommended: LINK_TYPE_WORD.Direct, level: "medium",
    title: "Broad default sharing link",
    why: "The link people get when they share without choosing reaches more people than the ones they meant.",
    change: `${ADMIN_SHARING}, File and folder links: choose "Specific people".`,
    ps: (p) => named(p.defaultLinkType, LINK_TYPE_WORD, ["Direct"]),
  },
  defaultLinkPermission: {
    setting: "Default link permission", recommended: LINK_PERMISSION_WORD.View, level: "medium",
    title: "Default sharing link can edit",
    why: "Links made without a choice let the people who get them change the content.",
    change: `${ADMIN_SHARING}, File and folder links: choose "View".`,
    ps: (p) => named(p.defaultLinkPermission, LINK_PERMISSION_WORD, [LINK_PERMISSIONS[1]]),
  },
  anyoneLinkExpiry: {
    setting: "Anyone links expire", recommended: "After 30 days or fewer", level: "medium",
    title: "Anyone links do not expire",
    why: "A link that needs no sign-in keeps working after the need for it ended.",
    change: `${ADMIN_SHARING}, Choose expiration and permissions options for Anyone links: set 30 days or fewer.`,
    ps: readAnyoneExpiry,
  },
  resharing: {
    setting: "Guests can share items they don't own", recommended: SWITCH_WORD.off, level: "medium",
    title: "Guests can share content further",
    why: "A guest can share files, folders and sites they do not own with more people outside the organization.",
    change: `${ADMIN_SHARING}, More external sharing settings: clear "Allow guests to share items they don't own".`,
    read: (s) => readSwitch(s.isResharingByExternalUsersEnabled, false, s, true),
  },
  guestSameAccount: {
    setting: "Guests must sign in with the invited account", recommended: SWITCH_WORD.on, level: "medium",
    title: "Invitations work with another account",
    why: "A guest can accept an invitation with an account other than the one it was sent to, so a forwarded invitation gives access.",
    change: `${ADMIN_SHARING}, More external sharing settings: select "Guests must sign in using the same account to which sharing invitations are sent".`,
    read: (s) => readSwitch(s.isRequireAcceptingUserToMatchInvitedUserEnabled, true, s, true),
  },
  guestReauth: {
    setting: "People who use a verification code must reauthenticate", recommended: "On, after 30 days or fewer", level: "low",
    title: "No reauthentication for verification codes",
    why: "Guests who sign in with a verification code keep access without proving again who they are.",
    change: `${ADMIN_SHARING}, More external sharing settings: select "People who use a verification code must reauthenticate after this many days" and set 30 or fewer.`,
    ps: (p, s) => readDays(p.guestReauth, p.guestReauthDays, REAUTH_DAYS, s),
  },
  guestExpiry: {
    setting: "Guest access expires", recommended: "On, after 90 days or fewer", level: "low",
    title: "Guest access does not expire",
    why: "Guests keep access to sites and files long after the work with them ended.",
    change: `${ADMIN_SHARING}, More external sharing settings: select "Guest access to a site or OneDrive will expire automatically after this many days" and set 90 or fewer.`,
    ps: (p, s) => readDays(p.guestExpiry, p.guestExpiryDays, GUEST_DAYS, s),
  },
  domains: {
    setting: "Limit external sharing by domain", recommended: `${DOMAIN_MODE_WORD.allowList} or ${DOMAIN_MODE_WORD.blockList}`, level: "low",
    title: "External sharing not limited by domain",
    why: "People can share with any outside domain, also with personal mail providers and competitors.",
    change: `${ADMIN_SHARING}, More external sharing settings: select "Limit external sharing by domain" and list the allowed or blocked domains.`,
    read: readDomains,
  },
  unmanagedDevices: {
    setting: "Access from unmanaged devices", recommended: UNMANAGED_WORD.AllowLimitedAccess, level: "medium",
    title: "Full access from unmanaged devices",
    why: "People can download and sync files to devices the organization does not manage.",
    change: `SharePoint admin center, Policies, Access control, Unmanaged devices: choose "Allow limited, web-only access" (it needs Entra ID P1).`,
    ps: (p) => named(p.unmanagedDevices, UNMANAGED_WORD, ["AllowLimitedAccess", "BlockAccess"]),
  },
  unmanagedSync: {
    setting: "Sync only on domain-joined PCs", recommended: SWITCH_WORD.on, level: "low",
    title: "Sync allowed on any PC",
    why: "The OneDrive sync app copies files to PCs the organization does not manage.",
    change: `SharePoint admin center, Settings, OneDrive sync: select "Allow syncing only on computers joined to specific domains" and add the domain GUIDs.`,
    read: (s) => readSwitch(s.isUnmanagedSyncAppForTenantRestricted, true, s, false),
  },
  legacyAuth: {
    setting: "Apps that don't use modern authentication", recommended: SWITCH_WORD.off, level: "medium",
    title: "Legacy authentication allowed",
    why: "Older apps sign in without modern authentication, so multifactor authentication and Conditional Access do not apply to them.",
    change: `SharePoint admin center, Policies, Access control, Apps that don't use modern authentication: choose "Block access".`,
    read: (s) => readSwitch(s.isLegacyAuthProtocolsEnabled, false, s, false),
  },
  idleSignOut: {
    setting: "Idle session sign-out", recommended: SWITCH_WORD.on, level: "low",
    title: "No idle session sign-out",
    why: "A browser left open on a shared or lost device stays signed in to SharePoint and OneDrive.",
    change: `SharePoint admin center, Policies, Access control, Idle session sign-out: turn it on.`,
    read: readIdle,
  },
} satisfies Record<string, BaselineSetting>;

export type SettingKey = keyof typeof BASELINE;

/** The settings in table order. */
export const SETTING_KEYS = Object.keys(BASELINE) as SettingKey[];

/** The baseline entry of a key, with its optional reader typed. */
export const baselineOf = (key: SettingKey): BaselineSetting => BASELINE[key];
