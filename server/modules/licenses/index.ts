// Licenses collector (D-015): subscribed products, the users who hold a license, their last
// activity (active user report) and last sign-in. One pass in layer 1; layer 2 has nothing left.
// GET only through the ReadOnlyClient (D-006). Permissions checked on Microsoft Learn 2026-12-11.
import { z } from "zod";
import type { CollectError } from "../../../shared/model";
import { PRODUCT_STATES, productBundle, userBundle, type LicenseUser, type Product } from "../../../shared/modules/licenses/model";
import { productTitle } from "../../../shared/modules/licenses/skus";
import { GRAPH as G, HttpError, type ReadOnlyClient } from "../../graph/client";
import { errorMessage, type Collector, type ModuleRun } from "../collector";

const GRAPH_SCOPES = [
  "https://graph.microsoft.com/LicenseAssignment.Read.All",
  "https://graph.microsoft.com/User.Read.All",
  "https://graph.microsoft.com/Reports.Read.All",
  // signInActivity; it also needs Entra ID P1. Without either, sign-in shows "Not available".
  "https://graph.microsoft.com/AuditLog.Read.All",
] as const;

const skuSchema = z.object({
  skuId: z.string(),
  skuPartNumber: z.string(),
  capabilityStatus: z.enum(PRODUCT_STATES),
  consumedUnits: z.number().int(),
  appliesTo: z.string().nullish(),
  prepaidUnits: z.object({ enabled: z.number().int(), warning: z.number().int(), suspended: z.number().int() }).partial().nullish(),
});

const userSchema = z.object({
  id: z.string(),
  displayName: z.string().nullish(),
  userPrincipalName: z.string(),
  accountEnabled: z.boolean().nullish(),
  userType: z.string().nullish(),
  assignedLicenses: z.array(z.object({ skuId: z.string() })).nullish(),
  signInActivity: z.object({ lastSuccessfulSignInDateTime: z.string().nullish() }).nullish(),
});
type RawUser = z.infer<typeof userSchema>;

export async function readProducts(c: ReadOnlyClient): Promise<Product[]> {
  const raw = await c.getAll<unknown>("graph", `${G}/v1.0/subscribedSkus?$select=skuId,skuPartNumber,capabilityStatus,consumedUnits,appliesTo,prepaidUnits`);
  return raw.map((r) => {
    const s = skuSchema.parse(r);
    const p = s.prepaidUnits ?? {};
    return {
      id: s.skuId, name: s.skuPartNumber, title: productTitle(s.skuPartNumber, s.skuId), status: s.capabilityStatus, enabled: p.enabled ?? 0, warning: p.warning ?? 0,
      suspended: p.suspended ?? 0, assigned: s.consumedUnits, appliesTo: s.appliesTo ?? "",
    };
  });
}

const USER_FIELDS = "id,displayName,userPrincipalName,accountEnabled,userType,assignedLicenses";

/** Every user, with sign-in when the tenant gives it (signInActivity pages hold at most 500). */
export async function readUsers(c: ReadOnlyClient): Promise<{ users: RawUser[]; signInKnown: boolean }> {
  try {
    const raw = await c.getAll<unknown>("graph", `${G}/v1.0/users?$select=${USER_FIELDS},signInActivity&$top=500`);
    return { users: raw.map((r) => userSchema.parse(r)), signInKnown: true };
  } catch (err) {
    // No AuditLog.Read.All or no Entra ID P1: read the users without sign-in.
    if (!(err instanceof HttpError) || err.status !== 403) throw err;
    const raw = await c.getAll<unknown>("graph", `${G}/v1.0/users?$select=${USER_FIELDS}&$top=999`);
    return { users: raw.map((r) => userSchema.parse(r)), signInKnown: false };
  }
}

/** Latest activity per sign-in name (lower case) from the active user report, over 180 days. */
export async function readActivity(c: ReadOnlyClient): Promise<Map<string, string | null>> {
  const raw = await c.getAll<Record<string, unknown>>("graph", `${G}/beta/reports/getOffice365ActiveUserDetail(period='D180')?$format=application/json`);
  const out = new Map<string, string | null>();
  for (const r of raw) {
    if (typeof r.userPrincipalName !== "string") continue;
    const dates = Object.entries(r).filter(([k, v]) => k.endsWith("LastActivityDate") && typeof v === "string" && v).map(([, v]) => v as string);
    out.set(r.userPrincipalName.toLowerCase(), dates.length ? dates.sort().at(-1)! : null);
  }
  return out;
}

export function licenseUser(u: RawUser, names: Map<string, string>, activity: Map<string, string | null> | null, signInKnown: boolean): LicenseUser {
  const key = u.userPrincipalName.toLowerCase();
  const known = activity?.has(key) ?? false;
  return {
    id: u.id, name: u.displayName || u.userPrincipalName, upn: u.userPrincipalName, enabled: u.accountEnabled !== false, guest: u.userType === "Guest",
    products: (u.assignedLicenses ?? []).map((l) => names.get(l.skuId) ?? productTitle(l.skuId, l.skuId)),
    lastActivity: known ? activity!.get(key)! : null, activityKnown: known,
    lastSignIn: u.signInActivity?.lastSuccessfulSignInDateTime ?? null, signInKnown,
  };
}

const error = (step: string, message: string): CollectError => ({ module: "licenses", itemId: null, step, message });

async function list(m: ModuleRun): Promise<void> {
  m.onProgress({ phase: "Reading licenses", done: 0, total: 0 });
  const products = await readProducts(m.client);
  const { users, signInKnown } = await readUsers(m.client);
  const errors: CollectError[] = [];
  const activity = await readActivity(m.client).catch((err: unknown) => {
    errors.push(error("activity report", errorMessage(err)));
    return null;
  });
  const names = new Map(products.map((p) => [p.id, p.title]));
  const licensed = users.filter((u) => (u.assignedLicenses ?? []).length > 0).map((u) => licenseUser(u, names, activity, signInKnown));
  if (activity && licensed.length && licensed.filter((u) => !u.activityKnown).length > licensed.length / 2) {
    errors.push(error("activity report", "The activity report does not list most users. If report settings conceal user names, a Global Administrator can turn this off: Settings > Org settings > Reports."));
  }
  const now = m.now().toISOString();
  m.run.putItems("licenses", [...products.map(productBundle), ...licensed.map(userBundle)], now);
  if (errors.length) m.run.addErrors(errors);
  m.onProgress({ phase: "Reading licenses", done: licensed.length, total: licensed.length });
}

export const licensesCollector: Collector = {
  id: "licenses",
  graphScopes: GRAPH_SCOPES,
  selectionKeys: () => [],
  prepare: async () => ({ context: {}, tenantDomain: null }),
  list,
  scan: async () => {},
};
