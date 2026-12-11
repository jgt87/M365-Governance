// The SharePoint tenant settings only PowerShell gives (D-012, D-026): one Get-SPOTenant through the
// session's reader, parsed with a schema. Each value is kept only when it is a name or number this
// version knows; anything else becomes null ("Not available"), never a value that reads as safe.
// Windows PowerShell 5.1's ConvertTo-Json writes an enum as its number, PowerShell 7 can write its
// name: both are taken. Names checked on Microsoft Learn (Set-SPOTenant, Set-SPOSite), 2026-12-11.
import { z } from "zod";
import type { CollectError } from "../../../shared/model";
import { PS_NOT_READ, TENANT_ITEM_ID, type TenantPs, type TenantPsSettings } from "../../../shared/modules/tenant/model";
import {
  LINK_PERMISSIONS, LINK_TYPES, SHARING_BY_NUMBER, SHARING_LEVELS, UNMANAGED_NUMBERED, UNMANAGED_POLICIES, type SharingLevel,
} from "../../../shared/modules/tenant/psNames";
import { PS_UNREADABLE_NOTE } from "../../../shared/modules/tenant/words";
import { PsError, type PsReader } from "../../powershell/types";
import { errorMessage } from "../collector";

/** A value as PowerShell may write it: a name, a number, or anything else (dropped). */
export const psValue = z.union([z.string().max(64), z.number()]).nullish().catch(null);
type PsValue = z.infer<typeof psValue>;

/** The name of a value: by its number (only below `numbered`) or by its name; null when this version does not know it. */
export function enumName<T extends string>(names: readonly T[], v: PsValue, numbered = names.length): T | null {
  if (typeof v === "number") return v >= 0 && v < numbered ? (names[v] ?? null) : null;
  return names.find((n) => n === v) ?? null;
}

/** A sharing level in Graph's form (`externalUserSharingOnly`), from PowerShell's number or name. */
export function sharingName(v: PsValue): SharingLevel | null {
  if (typeof v === "number") return enumName(SHARING_BY_NUMBER, v);
  return typeof v === "string" && v.length > 0 ? enumName(SHARING_LEVELS, v[0]!.toLowerCase() + v.slice(1)) : null;
}

/** The enum names as PowerShell writes them, in number order (the demo session writes its answers with them). */
export const PS_ENUM = {
  sharing: SHARING_BY_NUMBER.map((v) => v[0]!.toUpperCase() + v.slice(1)),
  linkType: LINK_TYPES,
  linkPermission: LINK_PERMISSIONS,
  unmanaged: UNMANAGED_POLICIES.slice(0, UNMANAGED_NUMBERED),
} as const;

/** Access from unmanaged devices: AuthenticationContext only by name, its number is not checked. */
export const unmanagedName = (v: PsValue) => enumName(UNMANAGED_POLICIES, v, UNMANAGED_NUMBERED);

const flag = z.boolean().nullish().catch(null);
const int = z.number().int().nullish().catch(null);

const rawTenantSchema = z.object({
  SharingCapability: psValue,
  OneDriveSharingCapability: psValue,
  DefaultSharingLinkType: psValue,
  DefaultLinkPermission: psValue,
  RequireAnonymousLinksExpireInDays: int,
  EmailAttestationRequired: flag,
  EmailAttestationReAuthDays: int,
  ExternalUserExpirationRequired: flag,
  ExternalUserExpireInDays: int,
  ConditionalAccessPolicy: psValue,
});
export type RawSpoTenant = z.infer<typeof rawTenantSchema>;

/** One object; a list of one (as some hosts write a single result) is taken too. */
export const single = (body: unknown): unknown => (Array.isArray(body) && body.length === 1 ? body[0] : body);

/** Get-SPOTenant, parsed; rejects with a PsError, or a schema error on output that is not an object. */
export async function readSpoTenant(ps: PsReader): Promise<RawSpoTenant> {
  return rawTenantSchema.parse(single(await ps.get("Get-SPOTenant")));
}

/** Whether the session can give the tenant's PowerShell settings. */
export const canReadTenant = (ps: PsReader) => ps.canRead("Get-SPOTenant");

export function toPsSettings(raw: RawSpoTenant): TenantPsSettings {
  return {
    oneDriveSharing: sharingName(raw.OneDriveSharingCapability),
    defaultLinkType: enumName(LINK_TYPES, raw.DefaultSharingLinkType),
    defaultLinkPermission: enumName(LINK_PERMISSIONS, raw.DefaultLinkPermission),
    anyoneLinkExpiryDays: raw.RequireAnonymousLinksExpireInDays ?? null,
    guestReauth: raw.EmailAttestationRequired ?? null,
    guestReauthDays: raw.EmailAttestationReAuthDays ?? null,
    guestExpiry: raw.ExternalUserExpirationRequired ?? null,
    guestExpiryDays: raw.ExternalUserExpireInDays ?? null,
    unmanagedDevices: unmanagedName(raw.ConditionalAccessPolicy),
  };
}

/** A PowerShell failure that is not "no session": shown as Not readable, with the reason in a run note. */
const failed = (err: unknown): { ps: TenantPs; error: CollectError } => ({
  ps: { state: "notReadable", settings: null },
  error: { module: "tenant", itemId: TENANT_ITEM_ID, step: "PowerShell tenant settings", message: `${PS_UNREADABLE_NOTE} ${errorMessage(err)}` },
});

/** The tenant's PowerShell settings: read, not connected (no note: a status, D-026), or not readable with a note. */
export async function readTenantPs(ps: PsReader): Promise<{ ps: TenantPs; error: CollectError | null }> {
  if (!canReadTenant(ps)) return { ps: PS_NOT_READ, error: null };
  try {
    return { ps: { state: "read", settings: toPsSettings(await readSpoTenant(ps)) }, error: null };
  } catch (err) {
    if (err instanceof PsError && err.kind === "notConnected") return { ps: PS_NOT_READ, error: null };
    return failed(err);
  }
}
