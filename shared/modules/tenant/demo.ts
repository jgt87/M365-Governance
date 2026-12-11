// Fictional tenant settings for demo mode and tests. Its own seeded generator: the other modules'
// draws do not change. Deterministic per seed. Some settings differ from the baseline, one has no
// value from Graph ("Not available"), and the PowerShell ones read as if a session were connected.
import { rng } from "../../demoData";
import { TENANT_ITEM_ID, type TenantBundle, type TenantPs, type TenantPsSettings, type TenantSettings } from "./model";
import { LINK_PERMISSIONS, LINK_TYPES, SHARING_LEVELS, UNMANAGED_POLICIES } from "./psNames";
import { TENANT_ITEM_TITLE } from "./words";

const SHARING = ["externalUserAndGuestSharing", "externalUserSharingOnly", "externalUserAndGuestSharing"];
const PARTNERS = ["partner.example", "supplier.example", "agency.example", "consult.example"];

const pick = <T>(list: readonly T[], r: () => number): T => list[Math.floor(r() * list.length)]!;

function demoSettings(r: () => number): TenantSettings {
  const allow = PARTNERS.slice(0, 1 + Math.floor(r() * PARTNERS.length));
  return {
    sharingCapability: pick(SHARING, r),
    sharingDomainRestrictionMode: r() < 0.5 ? "none" : "allowList",
    sharingAllowedDomainList: allow,
    sharingBlockedDomainList: [],
    isResharingByExternalUsersEnabled: r() < 0.7,
    isRequireAcceptingUserToMatchInvitedUserEnabled: r() < 0.5,
    isUnmanagedSyncAppForTenantRestricted: false,
    isLegacyAuthProtocolsEnabled: r() < 0.3,
    // Graph gives no idle sign-out policy here: the setting shows "Not available".
    idleSessionSignOut: null,
  };
}

/** The PowerShell settings as if a session were connected (D-026), from their own generator. */
function demoPsSettings(r: () => number): TenantPsSettings {
  return {
    oneDriveSharing: pick(SHARING_LEVELS, r),
    defaultLinkType: pick(LINK_TYPES.slice(1), r),
    defaultLinkPermission: pick(LINK_PERMISSIONS.slice(1), r),
    anyoneLinkExpiryDays: r() < 0.5 ? 0 : 14,
    guestReauth: true,
    guestReauthDays: 15,
    guestExpiry: r() < 0.5,
    guestExpiryDays: 60,
    // Sometimes no value PowerShell gave that this version knows: "Not available".
    unmanagedDevices: r() < 0.5 ? UNMANAGED_POLICIES[0] : null,
  };
}

/**
 * Seed offset of the generators for PowerShell facts (D-026), in every module's demo: the Graph
 * draws stay in their order, so earlier demo values and golden hashes do not change.
 */
export const PS_SEED = 1000;

/** The demo tenant's settings: one item. */
export function demoTenantSettings(seed = 31): TenantBundle[] {
  const r = rng(seed);
  const settings = demoSettings(r);
  const ps: TenantPs = { state: "read", settings: demoPsSettings(rng(seed + PS_SEED)) };
  return [{ tenant: { id: TENANT_ITEM_ID, title: TENANT_ITEM_TITLE, readable: true, readError: null, settings, ps } }];
}
