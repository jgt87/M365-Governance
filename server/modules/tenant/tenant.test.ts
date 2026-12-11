import { describe, expect, it } from "vitest";
import { fakeFetch } from "../../../tests/helpers/fakeFetch";
import { findingsForBundle } from "../../../shared/modules/tenant/rules";
import { rowsForBundle } from "../../../shared/modules/tenant/rows";
import { PS_NOT_READ, type TenantBundle } from "../../../shared/modules/tenant/model";
import { PS_NOT_CONNECTED as SHARED_NOT_CONNECTED, PS_UNREADABLE_NOTE, STATUS_WORD, UNREADABLE_NOTE } from "../../../shared/modules/tenant/words";
import { ReadOnlyClient } from "../../graph/client";
import { PS_NOT_CONNECTED, PsError, type PsReader } from "../../powershell/types";
import type { ModuleRun } from "../collector";
import { PS_NONE } from "../psNone";
import { readTenant, SETTINGS_URL, tenantCollector } from ".";
import { readTenantPs } from "./psTenant";

const client = (f: ReturnType<typeof fakeFetch>) => new ReadOnlyClient({ fetch: f.fetch, token: async () => "t", maxTries: 1 });

/** Graph's answer, shortened, with fields the module leaves out. */
const raw = {
  "@odata.type": "#microsoft.graph.sharepointSettings",
  sharingCapability: "externalUserAndGuestSharing",
  sharingDomainRestrictionMode: "allowList",
  sharingAllowedDomainList: ["partner.example", "supplier.example"],
  sharingBlockedDomainList: [],
  isResharingByExternalUsersEnabled: true,
  isRequireAcceptingUserToMatchInvitedUserEnabled: true,
  isUnmanagedSyncAppForTenantRestricted: false,
  isLegacyAuthProtocolsEnabled: false,
  idleSessionSignOut: { isEnabled: true, warnAfterInSeconds: 120, signOutAfterInSeconds: 300 },
  tenantDefaultTimezone: "(UTC+01:00) Amsterdam",
};

describe("tenant settings collector", () => {
  it("reads the settings with one GET and asks only for a read scope", async () => {
    const f = fakeFetch({ [SETTINGS_URL]: [{ status: 200, body: raw }] });
    const { bundle, error } = await readTenant(client(f));
    expect(error).toBeNull();
    expect(f.calls.map((c) => [c.method, c.url])).toEqual([["GET", "https://graph.microsoft.com/v1.0/admin/sharepoint/settings"]]);
    expect(tenantCollector.graphScopes).toEqual(["https://graph.microsoft.com/SharePointTenantSettings.Read.All"]);
    expect(bundle.tenant).toMatchObject({ readable: true, settings: { sharingCapability: "externalUserAndGuestSharing", idleSessionSignOut: { isEnabled: true, signOutAfterInSeconds: 300 } } });
    expect(findingsForBundle(bundle).map((f) => f.kind)).toEqual(["sharing", "resharing", "unmanagedSync"]);
  });

  it("takes the settings also when Graph wraps them in value, as Microsoft's example shows", async () => {
    const f = fakeFetch({ [SETTINGS_URL]: [{ status: 200, body: { value: raw } }] });
    expect((await readTenant(client(f))).bundle.tenant.settings.sharingAllowedDomainList).toEqual(["partner.example", "supplier.example"]);
  });

  it("keeps a missing value as unknown, not as off", async () => {
    const f = fakeFetch({ [SETTINGS_URL]: [{ status: 200, body: { sharingCapability: "disabled" } }] });
    const { bundle } = await readTenant(client(f));
    expect(bundle.tenant.settings).toMatchObject({ isLegacyAuthProtocolsEnabled: null, idleSessionSignOut: null });
    const legacy = rowsForBundle(bundle).rows.settings.find((r) => r.key.endsWith(":legacyAuth"))!;
    expect(legacy.cells.status).toBe(STATUS_WORD.unknown);
  });

  it("stores a 403 as not readable with a run note, never as no findings", async () => {
    const f = fakeFetch({ [SETTINGS_URL]: [{ status: 403, body: { error: { message: "Access denied" } } }] });
    const { bundle, error } = await readTenant(client(f));
    expect(bundle.tenant.readable).toBe(false);
    expect(error).toMatchObject({ module: "tenant", message: UNREADABLE_NOTE });
    // Graph's settings are Not readable; the PowerShell ones wait for a session (D-026).
    expect(new Set(rowsForBundle(bundle).rows.settings.map((r) => r.cells.status))).toEqual(new Set([STATUS_WORD.unreadable, STATUS_WORD.notConnected]));
    expect(findingsForBundle(bundle)).toEqual([]);
  });

  it("stores another failure as not readable with Graph's reason, and stops on a 401", async () => {
    const busy = fakeFetch({ [SETTINGS_URL]: [{ status: 404, body: { error: { message: "Not found" } } }] });
    const r = await readTenant(client(busy));
    expect(r.bundle.tenant.readable).toBe(false);
    expect(r.error?.message).toMatch(/^SharePoint tenant settings not read: /);
    const refused = fakeFetch({ [SETTINGS_URL]: [{ status: 401, body: {} }] });
    await expect(readTenant(client(refused))).rejects.toThrow();
  });

  it("puts one item in the run in layer 1 and adds the note", async () => {
    const f = fakeFetch({ [SETTINGS_URL]: [{ status: 403, body: {} }] });
    const put: unknown[][] = [];
    const errors: unknown[] = [];
    const m = {
      client: client(f), onProgress: () => {}, now: () => new Date("2026-12-01T09:00:00Z"), ps: PS_NONE,
      run: { putItems: (_m: string, b: unknown[]) => put.push(b), addErrors: (e: unknown[]) => errors.push(...e) },
    } as unknown as ModuleRun;
    await tenantCollector.list(m);
    expect(put).toHaveLength(1);
    expect(put[0]).toHaveLength(1);
    expect(errors).toHaveLength(1);
    // No session: the PowerShell settings are "not connected", with no run note of their own.
    expect((put[0]![0] as TenantBundle).tenant.ps).toEqual(PS_NOT_READ);
  });
});

/** A session that answers Get-SPOTenant with `answer`, or rejects with it when it is an error. */
const session = (answer: unknown, can = true): PsReader & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls, status: () => ({ state: "connected", connected: [], why: null }), canRead: () => can,
    get: async (command) => {
      calls.push(command);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
};

/** Get-SPOTenant as Windows PowerShell 5.1 writes it: enums as numbers, with fields left out. */
const SPO_TENANT = {
  SharingCapability: 2, OneDriveSharingCapability: 2, DefaultSharingLinkType: 3, DefaultLinkPermission: 2, RequireAnonymousLinksExpireInDays: 0,
  EmailAttestationRequired: false, EmailAttestationReAuthDays: 30, ExternalUserExpirationRequired: true, ExternalUserExpireInDays: 60,
  ConditionalAccessPolicy: 0, StorageQuota: 1048576,
};

describe("tenant settings from PowerShell (D-026)", () => {
  it("reads Get-SPOTenant once and takes enum numbers and names", async () => {
    const s = session(SPO_TENANT);
    const { ps, error } = await readTenantPs(s);
    expect(s.calls).toEqual(["Get-SPOTenant"]);
    expect(error).toBeNull();
    expect(ps).toEqual({ state: "read", settings: {
      oneDriveSharing: "externalUserAndGuestSharing", defaultLinkType: "AnonymousAccess", defaultLinkPermission: "Edit", anyoneLinkExpiryDays: 0,
      guestReauth: false, guestReauthDays: 30, guestExpiry: true, guestExpiryDays: 60, unmanagedDevices: "AllowFullAccess",
    } });
    const named = await readTenantPs(session([{ ...SPO_TENANT, DefaultSharingLinkType: "Direct", ConditionalAccessPolicy: "BlockAccess" }]));
    expect(named.ps.settings).toMatchObject({ defaultLinkType: "Direct", unmanagedDevices: "BlockAccess" });
  });

  it("keeps a value it does not know as null (Not available), never as a safe value", async () => {
    const { ps } = await readTenantPs(session({ ...SPO_TENANT, DefaultSharingLinkType: 9, ConditionalAccessPolicy: "Something", RequireAnonymousLinksExpireInDays: "x" }));
    expect(ps.settings).toMatchObject({ defaultLinkType: null, unmanagedDevices: null, anyoneLinkExpiryDays: null });
  });

  it("does not call PowerShell without a session, and gives no run note", async () => {
    const s = session(SPO_TENANT, false);
    expect(await readTenantPs(s)).toEqual({ ps: PS_NOT_READ, error: null });
    expect(s.calls).toEqual([]);
    expect(await readTenantPs(session(new PsError("notConnected", "gone")))).toEqual({ ps: PS_NOT_READ, error: null });
  });

  it("stores a PowerShell error or bad output as not readable, with the reason in a run note", async () => {
    for (const answer of [new PsError("failed", "Access denied"), "not an object"]) {
      const { ps, error } = await readTenantPs(session(answer));
      expect(ps).toEqual({ state: "notReadable", settings: null });
      expect(error).toMatchObject({ module: "tenant", step: "PowerShell tenant settings" });
      expect(error!.message.startsWith(PS_UNREADABLE_NOTE)).toBe(true);
    }
    expect((await readTenantPs(session(new PsError("failed", "Access denied")))).error!.message).toMatch(/Access denied$/);
  });

  it("uses the same not-connected words as the PowerShell contract", () => {
    expect(SHARED_NOT_CONNECTED).toBe(PS_NOT_CONNECTED);
  });
});
