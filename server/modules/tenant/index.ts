// Tenant settings collector (D-015, todo step 8): the SharePoint and OneDrive tenant settings from
// GET /v1.0/admin/sharepoint/settings, one item. Graph refusing them (no permission, or no Global
// Reader or SharePoint Administrator role) stores the item as "not readable", never as "no findings".
// Settings Graph does not give come from PowerShell's Get-SPOTenant when a session is connected
// (D-012, D-026, psTenant.ts). One request and one PowerShell read in layer 1; layer 2 has nothing left. GET only through the ReadOnlyClient (D-006). Property names and
// permission checked on Microsoft Learn 2026-12-11.
import { z } from "zod";
import type { CollectError } from "../../../shared/model";
import { MAX_DOMAINS, NO_SETTINGS, TENANT_ITEM_ID, type TenantBundle, type TenantSettings } from "../../../shared/modules/tenant/model";
import { TENANT_ITEM_TITLE, UNREADABLE_NOTE } from "../../../shared/modules/tenant/words";
import { GRAPH as G, HttpError, type ReadOnlyClient } from "../../graph/client";
import { errorMessage, type Collector, type ModuleRun } from "../collector";
import { readTenantPs } from "./psTenant";

const GRAPH_SCOPES = [
  // GET /admin/sharepoint/settings; the account also needs Global Reader or SharePoint Administrator.
  "https://graph.microsoft.com/SharePointTenantSettings.Read.All",
] as const;

export const SETTINGS_URL = `${G}/v1.0/admin/sharepoint/settings`;

const PHASE = "Reading tenant settings";

const flag = z.boolean().nullish();
const domains = z.array(z.string()).nullish();

/** The fields the baseline compares; Graph gives more, which are left out. */
const rawSettingsSchema = z.object({
  sharingCapability: z.string().nullish(),
  sharingDomainRestrictionMode: z.string().nullish(),
  sharingAllowedDomainList: domains,
  sharingBlockedDomainList: domains,
  isResharingByExternalUsersEnabled: flag,
  isRequireAcceptingUserToMatchInvitedUserEnabled: flag,
  isUnmanagedSyncAppForTenantRestricted: flag,
  isLegacyAuthProtocolsEnabled: flag,
  idleSessionSignOut: z.object({ isEnabled: flag, signOutAfterInSeconds: z.number().int().nullish() }).nullish(),
});
type RawSettings = z.infer<typeof rawSettingsSchema>;

/** Microsoft's example answer wraps the settings in "value"; the resource itself does not. Take either. */
const unwrap = (body: unknown): unknown => {
  const inner = (body as { value?: unknown } | null)?.value;
  return inner !== null && typeof inner === "object" && !Array.isArray(inner) ? inner : body;
};

const list = (v: string[] | null | undefined) => (v ? v.slice(0, MAX_DOMAINS) : null);

export function toSettings(raw: RawSettings): TenantSettings {
  const idle = raw.idleSessionSignOut;
  return {
    sharingCapability: raw.sharingCapability ?? null,
    sharingDomainRestrictionMode: raw.sharingDomainRestrictionMode ?? null,
    sharingAllowedDomainList: list(raw.sharingAllowedDomainList),
    sharingBlockedDomainList: list(raw.sharingBlockedDomainList),
    isResharingByExternalUsersEnabled: raw.isResharingByExternalUsersEnabled ?? null,
    isRequireAcceptingUserToMatchInvitedUserEnabled: raw.isRequireAcceptingUserToMatchInvitedUserEnabled ?? null,
    isUnmanagedSyncAppForTenantRestricted: raw.isUnmanagedSyncAppForTenantRestricted ?? null,
    isLegacyAuthProtocolsEnabled: raw.isLegacyAuthProtocolsEnabled ?? null,
    idleSessionSignOut: idle ? { isEnabled: idle.isEnabled ?? null, signOutAfterInSeconds: idle.signOutAfterInSeconds ?? null } : null,
  };
}

const bundle = (settings: TenantSettings, readError: string | null): TenantBundle => ({
  tenant: { id: TENANT_ITEM_ID, title: TENANT_ITEM_TITLE, readable: readError === null, readError, settings },
});

/**
 * The tenant's settings as one bundle, and a run note when they could not be read. A 401 (the
 * sign-in itself) stops the run; any other answer Graph refuses or fails with (403, 404, a 5xx
 * after the client's retries) makes the item "not readable" with the reason.
 */
export async function readTenant(c: ReadOnlyClient): Promise<{ bundle: TenantBundle; error: CollectError | null }> {
  try {
    const body = await c.get<unknown>("graph", SETTINGS_URL);
    return { bundle: bundle(toSettings(rawSettingsSchema.parse(unwrap(body))), null), error: null };
  } catch (err) {
    if (!(err instanceof HttpError) || err.status === 401) throw err;
    const message = err.status === 403 ? UNREADABLE_NOTE : `SharePoint tenant settings not read: ${errorMessage(err)}`;
    return { bundle: bundle(NO_SETTINGS, errorMessage(err)), error: { module: "tenant", itemId: TENANT_ITEM_ID, step: "tenant settings", message } };
  }
}

async function listTenant(m: ModuleRun): Promise<void> {
  m.onProgress({ phase: PHASE, done: 0, total: 1 });
  const { bundle: b, error } = await readTenant(m.client);
  const fromPs = await readTenantPs(m.ps);
  m.run.putItems("tenant", [{ tenant: { ...b.tenant, ps: fromPs.ps } }], m.now().toISOString());
  const errors = [error, fromPs.error].filter((e): e is CollectError => e !== null);
  if (errors.length) m.run.addErrors(errors);
  m.onProgress({ phase: PHASE, done: 1, total: 1 });
}

export const tenantCollector: Collector = {
  id: "tenant",
  graphScopes: GRAPH_SCOPES,
  selectionKeys: () => [],
  prepare: async () => ({ context: {}, tenantDomain: null }),
  list: listTenant,
  scan: async () => {},
};
