// Licenses collector (D-015): subscribed products, the users who hold a license, their last
// activity (active user report), last sign-in and end date (D-024), and which are shared mailboxes
// (Exchange Online PowerShell, D-026, mailboxes.ts). One pass in layer 1; layer 2 has nothing left.
// GET only through the ReadOnlyClient (D-006). Permissions checked on Microsoft Learn 2026-12-11.
import { z } from "zod";
import type { CollectError } from "../../../shared/model";
import { PRODUCT_STATES, productBundle, userBundle, type LicenseUser, type Product } from "../../../shared/modules/licenses/model";
import { productTitle } from "../../../shared/modules/licenses/skus";
import { GRAPH as G, HttpError, type ReadOnlyClient } from "../../graph/client";
import { errorMessage, type Collector, type ModuleRun } from "../collector";
import { markMailbox, sharedMailboxState } from "./mailboxes";

const GRAPH_SCOPES = [
  "https://graph.microsoft.com/LicenseAssignment.Read.All",
  "https://graph.microsoft.com/User.Read.All",
  "https://graph.microsoft.com/Reports.Read.All",
  // signInActivity; it also needs Entra ID P1. Without either, sign-in shows "Not available".
  "https://graph.microsoft.com/AuditLog.Read.All",
  // employeeLeaveDateTime (D-024); the account also needs Lifecycle Workflows Administrator or
  // Global Reader. Without them, the end date shows "Not available".
  "https://graph.microsoft.com/User-LifeCycleInfo.Read.All",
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
  onPremisesSyncEnabled: z.boolean().nullish(),
});
type RawUser = z.infer<typeof userSchema>;

const leaveSchema = z.object({ id: z.string(), employeeLeaveDateTime: z.string().nullish() });

/** The end date per user id (D-024); null when it cannot be read (403: permission or role). */
export async function readLeaveDates(c: ReadOnlyClient): Promise<Map<string, string | null> | null> {
  try {
    const raw = await c.getAll<unknown>("graph", `${G}/v1.0/users?$select=id,employeeLeaveDateTime&$top=999`);
    return new Map(raw.map((r) => leaveSchema.parse(r)).map((u) => [u.id, u.employeeLeaveDateTime ?? null]));
  } catch (err) {
    if (err instanceof HttpError && err.status === 403) return null;
    throw err;
  }
}

/** A run note when the end dates say nothing: not readable, or set for no licensed user. */
export function leaveNote(leave: Map<string, string | null> | null, licensed: LicenseUser[]): string | null {
  if (!leave) return "End dates not readable: they need the permission User-LifeCycleInfo.Read.All and the Lifecycle Workflows Administrator or Global Reader role. The column shows Not available.";
  if (licensed.length && !licensed.some((u) => u.leaveDate)) return "No licensed user has an end date (employeeLeaveDateTime). Entra Connect does not sync the Active Directory end date by default; IT can map it.";
  return null;
}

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

const USER_FIELDS = "id,displayName,userPrincipalName,accountEnabled,userType,assignedLicenses,onPremisesSyncEnabled";

/** Page sizes for the user list with sign-in: signInActivity pages hold at most 500. */
const SIGN_IN_PAGES = [500, 100];

/**
 * Every user, with sign-in when the tenant gives it. A 5xx on a later page ("The continuation
 * cannot be processed currently", operator, 2026-12-11) survives the client's retries of that same
 * page: the list starts again with smaller pages, and if that fails too, the users are read without
 * sign-in and `note` says why, so the run goes on. A 403 (no AuditLog.Read.All or no Entra ID P1)
 * reads them without sign-in at once.
 */
export async function readUsers(c: ReadOnlyClient): Promise<{ users: RawUser[]; signInKnown: boolean; note: string | null }> {
  let note: string | null = null;
  for (const top of SIGN_IN_PAGES) {
    try {
      const raw = await c.getAll<unknown>("graph", `${G}/v1.0/users?$select=${USER_FIELDS},signInActivity&$top=${top}`);
      return { users: raw.map((r) => userSchema.parse(r)), signInKnown: true, note: null };
    } catch (err) {
      if (!(err instanceof HttpError) || !(err.status === 403 || err.status >= 500)) throw err;
      if (err.status === 403) break;
      note = `Last sign-in not read: Microsoft Graph answered ${err.message} while listing the users.`;
    }
  }
  const raw = await c.getAll<unknown>("graph", `${G}/v1.0/users?$select=${USER_FIELDS}&$top=999`);
  return { users: raw.map((r) => userSchema.parse(r)), signInKnown: false, note };
}

/** Latest activity per sign-in name (lower case) from the active user report, over 180 days. */
export async function readActivity(c: ReadOnlyClient): Promise<Map<string, string | null>> {
  const raw = await c.getAllRestarting<Record<string, unknown>>("graph", `${G}/beta/reports/getOffice365ActiveUserDetail(period='D180')?$format=application/json`);
  const out = new Map<string, string | null>();
  for (const r of raw) {
    if (typeof r.userPrincipalName !== "string") continue;
    const dates = Object.entries(r).filter(([k, v]) => k.endsWith("LastActivityDate") && typeof v === "string" && v).map(([, v]) => v as string);
    out.set(r.userPrincipalName.toLowerCase(), dates.length ? dates.sort().at(-1)! : null);
  }
  return out;
}

export function licenseUser(u: RawUser, names: Map<string, string>, activity: Map<string, string | null> | null, signInKnown: boolean, leave: Map<string, string | null> | null = null): LicenseUser {
  const key = u.userPrincipalName.toLowerCase();
  const known = activity?.has(key) ?? false;
  return {
    id: u.id, name: u.displayName || u.userPrincipalName, upn: u.userPrincipalName, enabled: u.accountEnabled !== false, guest: u.userType === "Guest",
    products: (u.assignedLicenses ?? []).map((l) => names.get(l.skuId) ?? productTitle(l.skuId, l.skuId)),
    lastActivity: known ? activity!.get(key)! : null, activityKnown: known,
    lastSignIn: u.signInActivity?.lastSuccessfulSignInDateTime ?? null, signInKnown,
    ...leaveFacts(u, leave),
  };
}

const leaveFacts = (u: RawUser, leave: Map<string, string | null> | null) => ({
  leaveDate: leave?.get(u.id) ?? null, leaveKnown: leave !== null, synced: u.onPremisesSyncEnabled === true,
});

const error = (step: string, message: string): CollectError => ({ module: "licenses", itemId: null, step, message });

/** The note when the activity report lists fewer than half of the licensed users, or null. */
function activityGap(activity: Map<string, string | null> | null, licensed: LicenseUser[]): CollectError | null {
  if (!activity || !licensed.length || licensed.filter((u) => !u.activityKnown).length <= licensed.length / 2) return null;
  return error("activity report", "The activity report does not list most users. If report settings conceal user names, a Global Administrator can turn this off: Settings > Org settings > Reports.");
}

async function list(m: ModuleRun): Promise<void> {
  m.onProgress({ phase: "Reading licenses", done: 0, total: 0 });
  const products = await readProducts(m.client);
  const { users, signInKnown, note: usersNote } = await readUsers(m.client);
  // A stopped run reads no reports after the user list and stores nothing: the earlier run's copy stays.
  if (m.signal.aborted) return;
  const errors: CollectError[] = usersNote ? [error("user list", usersNote)] : [];
  const activity = await readActivity(m.client).catch((err: unknown) => {
    errors.push(error("activity report", errorMessage(err)));
    return null;
  });
  const leave = await readLeaveDates(m.client).catch((err: unknown) => {
    errors.push(error("end dates", errorMessage(err)));
    return null;
  });
  const names = new Map(products.map((p) => [p.id, p.title]));
  const mailboxes = await sharedMailboxState(m.ps);
  errors.push(...mailboxes.errors);
  const licensed = users.filter((u) => (u.assignedLicenses ?? []).length > 0)
    .map((u) => markMailbox(licenseUser(u, names, activity, signInKnown, leave), mailboxes.list, mailboxes.state));
  const note = leaveNote(leave, licensed);
  if (note && !errors.some((e) => e.step === "end dates")) errors.push(error("end dates", note));
  const gap = activityGap(activity, licensed);
  if (gap) errors.push(gap);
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
