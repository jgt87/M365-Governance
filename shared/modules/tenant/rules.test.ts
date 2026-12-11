import { describe, expect, it } from "vitest";
import { tenant } from ".";
import { BASELINE, SETTING_KEYS, type SettingKey } from "./baseline";
import { demoTenantSettings } from "./demo";
import { NO_SETTINGS, PS_NOT_READ, TENANT_ITEM_ID, type Tenant, type TenantPs, type TenantPsSettings, type TenantSettings } from "./model";
import { rowsForBundle } from "./rows";
import { findingsForBundle, RULES, settingState } from "./rules";
import { TENANT_VIEWS } from "./views";
import { PS_NOT_CONNECTED, STATUS_WORD } from "./words";

/** Settings that meet the baseline in every setting Graph gives. */
const GOOD: TenantSettings = {
  sharingCapability: "externalUserSharingOnly", sharingDomainRestrictionMode: "allowList", sharingAllowedDomainList: ["partner.example"], sharingBlockedDomainList: [],
  isResharingByExternalUsersEnabled: false, isRequireAcceptingUserToMatchInvitedUserEnabled: true, isUnmanagedSyncAppForTenantRestricted: true,
  isLegacyAuthProtocolsEnabled: false, idleSessionSignOut: { isEnabled: true, signOutAfterInSeconds: 3600 },
};
const t = (over: Partial<TenantSettings> = {}, readable = true): Tenant => ({
  id: TENANT_ITEM_ID, title: "SharePoint and OneDrive", readable, readError: readable ? null : "403", settings: { ...GOOD, ...over },
});
const kinds = (over: Partial<TenantSettings>) => findingsForBundle({ tenant: t(over) }).map((f) => f.kind);
/** PowerShell settings that meet the baseline. */
const PS_GOOD: TenantPsSettings = {
  oneDriveSharing: "externalUserSharingOnly", defaultLinkType: "Direct", defaultLinkPermission: "View", anyoneLinkExpiryDays: 14,
  guestReauth: true, guestReauthDays: 15, guestExpiry: true, guestExpiryDays: 60, unmanagedDevices: "AllowLimitedAccess",
};
const PS_KEYS: SettingKey[] = ["oneDriveSharing", "defaultLinkType", "defaultLinkPermission", "anyoneLinkExpiry", "guestReauth", "guestExpiry", "unmanagedDevices"];
const withPs = (ps: TenantPs, over: Partial<TenantSettings> = {}): Tenant => ({ ...t(over), ps });
const kindsWith = (over: Partial<TenantSettings>, ps: Partial<TenantPsSettings>) =>
  findingsForBundle({ tenant: withPs({ state: "read", settings: { ...PS_GOOD, ...ps } }, over) }).map((f) => f.kind);
const psKinds = (ps: Partial<TenantPsSettings>) => kindsWith({}, ps);
const cells = (x: Tenant) => rowsForBundle({ tenant: x }).rows.settings.map((r) => r.cells);

describe("tenant settings baseline", () => {
  it("gives no finding when every Graph setting meets the baseline", () => {
    expect(kinds({})).toEqual([]);
  });

  it("flags each Graph setting that differs, with the table's level", () => {
    expect(findingsForBundle({ tenant: t({ sharingCapability: "externalUserAndGuestSharing" }) })).toMatchObject([{ kind: "sharing", level: "high", target: BASELINE.sharing.setting }]);
    expect(kinds({ isResharingByExternalUsersEnabled: true })).toEqual(["resharing"]);
    expect(kinds({ isRequireAcceptingUserToMatchInvitedUserEnabled: false })).toEqual(["guestSameAccount"]);
    expect(kinds({ sharingDomainRestrictionMode: "none" })).toEqual(["domains"]);
    expect(kinds({ isUnmanagedSyncAppForTenantRestricted: false })).toEqual(["unmanagedSync"]);
    expect(kinds({ isLegacyAuthProtocolsEnabled: true })).toEqual(["legacyAuth"]);
    expect(kinds({ idleSessionSignOut: { isEnabled: false, signOutAfterInSeconds: null } })).toEqual(["idleSignOut"]);
  });

  it("does not flag guest settings when external sharing is off", () => {
    expect(kinds({ sharingCapability: "disabled", isResharingByExternalUsersEnabled: true, isRequireAcceptingUserToMatchInvitedUserEnabled: false, sharingDomainRestrictionMode: "none" })).toEqual([]);
  });

  it("shows a value Graph does not give as Not available, never as meeting the baseline", () => {
    const s = settingState(t({ idleSessionSignOut: null }), "idleSignOut");
    expect(s).toEqual({ key: "idleSignOut", value: null, status: "unknown" });
    expect(kinds({ idleSessionSignOut: null, sharingCapability: null, isLegacyAuthProtocolsEnabled: null })).toEqual([]);
    // A level this version does not know is shown as it is and not judged.
    expect(settingState(t({ sharingCapability: "unknownFutureValue" }), "sharing")).toEqual({ key: "sharing", value: "unknownFutureValue", status: "unknown" });
  });

  it("shows the settings only PowerShell gives as not connected without a session (D-026), with no finding", () => {
    const ps = SETTING_KEYS.filter((k) => !("read" in BASELINE[k]));
    expect(ps).toEqual(PS_KEYS);
    for (const k of ps) expect(settingState(t(), k)).toEqual({ key: k, value: null, status: "notConnected" });
    expect(settingState(withPs(PS_NOT_READ), "oneDriveSharing").status).toBe("notConnected");
    expect(STATUS_WORD.notConnected).toBe(PS_NOT_CONNECTED);
    expect(PS_NOT_CONNECTED).toBe("Not readable: PowerShell not connected");
    // Every PowerShell setting would differ, and none is a finding without a session.
    expect(findingsForBundle({ tenant: { ...t(), ps: undefined } })).toEqual([]);
  });

  it("judges the PowerShell settings when the session read them", () => {
    expect(findingsForBundle({ tenant: withPs({ state: "read", settings: PS_GOOD }) })).toEqual([]);
    expect(psKinds({ oneDriveSharing: "externalUserAndGuestSharing", defaultLinkType: "AnonymousAccess", defaultLinkPermission: "Edit" }).sort()).toEqual(["defaultLinkPermission", "defaultLinkType", "oneDriveSharing"]);
    expect(psKinds({ anyoneLinkExpiryDays: 0 })).toEqual([]); // no Anyone links possible: SharePoint is below Anyone
    expect(kindsWith({ sharingCapability: "externalUserAndGuestSharing" }, { anyoneLinkExpiryDays: 0 })).toEqual(["sharing", "anyoneLinkExpiry"]);
    expect(psKinds({ guestReauth: false, guestExpiry: true, guestExpiryDays: 365, unmanagedDevices: "AllowFullAccess" }).sort()).toEqual(["guestExpiry", "guestReauth", "unmanagedDevices"]);
    const rows = rowsForBundle({ tenant: withPs({ state: "read", settings: PS_GOOD }) }).rows.settings;
    const cell = (k: string) => rows.find((r) => r.key.endsWith(`:${k}`))!.cells;
    expect(cell("guestReauth")).toMatchObject({ value: "On, after 15 days", status: STATUS_WORD.meets });
    expect(cell("anyoneLinkExpiry")).toMatchObject({ value: "After 14 days", status: STATUS_WORD.meets });
    expect(cell("unmanagedDevices").value).toBe("Allow limited, web-only access");
  });

  it("shows an unknown or missing PowerShell value as Not available, and a PowerShell error as Not readable", () => {
    // "None": a name with no word in the admin center, shown as it is and not judged.
    expect(settingState(withPs({ state: "read", settings: { ...PS_GOOD, defaultLinkType: "None" } }), "defaultLinkType")).toEqual({ key: "defaultLinkType", value: "None", status: "unknown" });
    expect(settingState(withPs({ state: "read", settings: { ...PS_GOOD, unmanagedDevices: null } }), "unmanagedDevices")).toEqual({ key: "unmanagedDevices", value: null, status: "unknown" });
    expect(settingState(withPs({ state: "read", settings: { ...PS_GOOD, defaultLinkType: null } }), "defaultLinkType").status).toBe("unknown");
    const failed = withPs({ state: "notReadable", settings: null });
    for (const k of PS_KEYS) expect(settingState(failed, k).status).toBe("unreadable");
    expect(findingsForBundle({ tenant: failed })).toEqual([]);
    expect(tenant.item({ tenant: failed }).readability).toBe("partial");
  });

  it("shows every Graph setting as Not readable, with no finding, when Graph refused the settings", () => {
    const x = t(NO_SETTINGS, false);
    expect(findingsForBundle({ tenant: x })).toEqual([]);
    const graph = cells(x).filter((_, i) => !PS_KEYS.includes(SETTING_KEYS[i]!));
    expect(new Set(graph.map((c) => c.status))).toEqual(new Set([STATUS_WORD.unreadable]));
    expect(tenant.item({ tenant: x }).readability).toBe("none");
    expect(tenant.item({ tenant: t() }).readability).toBe("full");
  });

  it("gives one row per setting with value, recommended, status and the change", () => {
    const rows = rowsForBundle({ tenant: t({ isLegacyAuthProtocolsEnabled: true }) }).rows.settings;
    expect(rows.map((r) => r.key)).toEqual(SETTING_KEYS.map((k) => `${TENANT_ITEM_ID}:${k}`));
    const legacy = rows.find((r) => r.key.endsWith(":legacyAuth"))!;
    expect(legacy.level).toBe(RULES.legacyAuth.level);
    expect(legacy.cells).toMatchObject({ value: "On", recommended: "Off", status: STATUS_WORD.differs, change: BASELINE.legacyAuth.change });
    expect(rows.find((r) => r.key.endsWith(":domains"))!.cells.value).toBe("Allow list (1 domain)");
    expect(rows.find((r) => r.key.endsWith(":idleSignOut"))!.cells.value).toBe("On, after 60 minutes");
  });

  it("gives every demo row a cell for each column but the scan time, and stays the same per seed", () => {
    const demo = demoTenantSettings();
    expect(JSON.stringify(demoTenantSettings())).toBe(JSON.stringify(demo));
    expect(demo).toHaveLength(1);
    const { rows, findings } = rowsForBundle(demo[0]!);
    for (const r of rows.settings) for (const c of TENANT_VIEWS.settings.columns.filter((c) => c.key !== "scanned")) expect(r.cells, c.key).toHaveProperty(c.key);
    const status = new Set(rows.settings.map((r) => r.cells.status));
    // The demo reads PowerShell as if connected: no "not connected" status.
    expect(status).toEqual(new Set([STATUS_WORD.meets, STATUS_WORD.differs, STATUS_WORD.unknown]));
    expect(demo[0]!.tenant.ps?.state).toBe("read");
    expect(findings.length).toBeGreaterThan(0);
    expect(tenant.bundleSchema.parse(demo[0])).toEqual(demo[0]);
    expect(JSON.stringify(demo)).not.toMatch(/@|\.(com|net|org)\b/);
  });
});
