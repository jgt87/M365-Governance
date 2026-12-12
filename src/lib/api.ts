// Calls to the local server. Responses are checked with the shared schemas before use.
import { z } from "zod";
import { groupsPageSchema, MODULE_IDS, RISK_LEVELS, runDetailSchema, runSummarySchema, rowsPageSchema, type ModuleId, type RiskLevel } from "../../shared/model";
import type { CollectRequest, ViewId } from "../../shared/registry";
import { storagePriceSettingSchema, type StoragePrice } from "../../shared/storagePrice";

const jobSchema = z.object({
  status: z.enum(["idle", "running", "done", "failed"]),
  phase: z.string(),
  done: z.number(),
  total: z.number(),
  startedAt: z.string().nullable(),
  runId: z.string().nullable(),
  error: z.string().nullable(),
});
export type Job = z.infer<typeof jobSchema>;

/** The app the sign-in uses (D-023): the own app registration, or Microsoft's public app. */
const appSchema = z.object({ mode: z.enum(["own", "public"]), clientId: z.string().nullable(), tenantId: z.string().nullable() });
export type AppState = z.infer<typeof appSchema>;

const registrationsSchema = z.object({ items: z.array(z.object({ clientId: z.string(), name: z.string(), fits: z.boolean() })) });
export type AppRegistration = z.infer<typeof registrationsSchema>["items"][number];

/** The tenant name and ID of Settings, Tenant (D-027); null where not set. */
const tenantStateSchema = z.object({ name: z.string().nullable(), id: z.string().nullable() });
export type TenantState = z.infer<typeof tenantStateSchema>;
const setTenantSchema = z.object({ tenant: tenantStateSchema, switched: z.boolean() });

const statusSchema = z.object({ demo: z.boolean(), modules: z.array(z.enum(MODULE_IDS)), user: z.string().nullable(), job: jobSchema, resumable: z.boolean(), app: appSchema, tenant: tenantStateSchema });
export type ServerStatus = z.infer<typeof statusSchema>;

/** The PowerShell modules and session states, as server/powershell/types.ts names them (D-026). */
export type PsModuleId = "sharepoint" | "exchange" | "teams";
export const PS_MODULE_IDS: readonly [PsModuleId, ...PsModuleId[]] = ["sharepoint", "exchange", "teams"];
const psStatusSchema = z.object({
  state: z.enum(["off", "starting", "connecting", "connected", "failed"]),
  connected: z.array(z.object({ module: z.enum(PS_MODULE_IDS), account: z.string().nullable() })),
  why: z.string().nullable(),
  /** Per module: installed on the machine (null: not known yet), its install command, its own failure. */
  modules: z.array(z.object({ module: z.enum(PS_MODULE_IDS), installed: z.boolean().nullable(), install: z.string().max(200), why: z.string().nullable() })),
  checking: z.boolean(),
});
export type PsSessionStatus = z.infer<typeof psStatusSchema>;

const listSchema = z.object({ items: z.array(runSummarySchema), unreadable: z.array(z.string()) });
export type RunList = z.infer<typeof listSchema>;

const findingSchema = z.object({ id: z.string(), kind: z.string(), level: z.enum(RISK_LEVELS), module: z.enum(MODULE_IDS), itemId: z.string(), target: z.string(), count: z.number(), firstSeen: z.string().nullable() });
/** One item for its panel; the module checks `bundle` with its own schema. */
const itemDetailSchema = z.object({ module: z.enum(MODULE_IDS), bundle: z.unknown(), findings: z.array(findingSchema), scannedAt: z.string().nullable() });
export type ItemDetail = z.infer<typeof itemDetailSchema>;

/** What one table page asks for. */
export interface RowRequest {
  view: ViewId;
  text: string;
  levels: RiskLevel[];
  sort: string;
  dir: "asc" | "desc";
  offset: number;
  limit: number;
  /** Only this item's rows: a group row opened in a grouped view. */
  item?: { module: ModuleId; id: string };
}

export function rowParams(r: Omit<RowRequest, "offset" | "limit"> & Partial<Pick<RowRequest, "offset" | "limit">>): string {
  const p = new URLSearchParams({ view: r.view, q: r.text, levels: r.levels.join(","), sort: r.sort, dir: r.dir });
  if (r.offset !== undefined) p.set("offset", String(r.offset));
  if (r.limit !== undefined) p.set("limit", String(r.limit));
  // The names match the server's query schema keys (server/app.ts).
  const item = r.item ? { module: r.item.module, item: r.item.id } : {};
  for (const [k, v] of Object.entries(item)) p.set(k, v);
  return p.toString();
}

/** The header the server needs on every state-changing request. */
const APP_HEADERS = { "X-M365Gov": "1", "Content-Type": "application/json" };

async function call<T>(schema: z.ZodType<T>, url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error("The local server does not answer. Start it with npm run serve, then try again.");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (body as { error?: unknown } | null)?.error;
    throw new Error(typeof msg === "string" ? msg : `The server answered ${res.status}.`);
  }
  return schema.parse(body);
}

/** A failed call's message for the person; a thrown non-error means the server did not answer. */
export const errorText = (err: unknown): string => (err instanceof Error ? err.message : "The server did not answer.");

/** Sent on the window after the storage price changed, so a shown cost estimate reads it again. */
export const STORAGE_PRICE_EVENT = "m365gov:storage-price";

const post = (body: unknown = {}): RequestInit => ({ method: "POST", headers: APP_HEADERS, body: JSON.stringify(body) });
const run = (id: string) => `/api/runs/${encodeURIComponent(id)}`;

export const api = {
  status: () => call(statusSchema, "/api/status"),
  runs: () => call(listSchema, "/api/runs"),
  run: (id: string) => call(runDetailSchema, run(id)),
  rows: (id: string, r: RowRequest) => call(rowsPageSchema, `${run(id)}/rows?${rowParams(r)}`),
  /** A grouped view's page: one row per item over the rows that match. */
  groups: (id: string, r: RowRequest) => call(groupsPageSchema, `${run(id)}/groups?${rowParams(r)}`),
  item: (id: string, module: ModuleId, itemId: string) => call(itemDetailSchema, `${run(id)}/items/${module}/${encodeURIComponent(itemId)}`),
  /** The item report, one HTML file for the item's owner. */
  reportUrl: (id: string, module: ModuleId, itemId: string) => `${run(id)}/items/${module}/${encodeURIComponent(itemId)}/report`,
  /** A view's summary over all its rows (ModuleDef.summaries), checked with the module's schema. */
  summary: <T>(id: string, view: string, schema: z.ZodType<T>) => call(z.object({ summary: schema }), `${run(id)}/summary?view=${encodeURIComponent(view)}`).then((r) => r.summary),
  exportUrl: (id: string, r: Omit<RowRequest, "offset" | "limit">) => `${run(id)}/export?${rowParams(r)}`,
  signIn: () => call(z.object({ user: z.string().nullable() }), "/api/signin", post()),
  cancelSignIn: () => call(z.object({ cancelled: z.boolean() }), "/api/signin/cancel", post()),
  signOut: () => call(z.object({ user: z.null() }), "/api/signout", post()),
  /** Every item of the modules that are on (or continue a stopped run), or only the named items. */
  collect: (selected?: CollectRequest["selected"]) => call(jobSchema, "/api/collect", post(selected ? { selected } : {})),
  /** Stops the running collection after the calls in progress; the status poll shows when it has stopped. */
  stopCollect: () => call(z.object({ job: jobSchema }), "/api/collect/stop", post()).then((r) => r.job),
  /** The tenant's app registrations; the sign-in page may ask once for the permission to list them. */
  findApps: () => call(registrationsSchema, "/api/app/registrations", post()),
  /** Signs in with this app registration from now on; null: Microsoft's public app. */
  setApp: (clientId: string | null) => call(appSchema, "/api/app", post({ clientId })),
  setTenant: (tenant: TenantState) => call(setTenantSchema, "/api/tenant", post(tenant)),
  /** Turns on these modules and off the others; the server writes them to the settings file. */
  setModules: (modules: ModuleId[]) => call(z.object({ modules: z.array(z.enum(MODULE_IDS)) }), "/api/modules", post({ modules })),
  /** The PowerShell session: its state, the modules connected with their accounts, and why not (D-026). */
  powershellStatus: () => call(psStatusSchema, "/api/powershell/status"),
  /** Starts the check of which PowerShell modules this machine has; the status says when it is done. */
  checkPowerShell: () => call(psStatusSchema, "/api/powershell/check", post()),
  /** Runs the module's Connect- command in the PowerShell window; the operator signs in there. The
   *  answer's body is not used: the caller reads the status again. */
  connectPowerShell: (module: PsModuleId) => call(z.unknown(), "/api/powershell/connect", post({ module })).then(() => undefined),
  /** Runs the module's Disconnect- command; the caller reads the status again. */
  disconnectPowerShell: (module: PsModuleId) => call(z.unknown(), "/api/powershell/disconnect", post({ module })).then(() => undefined),
  /** The price per GB of storage; null: none set, so no cost is shown. */
  storagePrice: () => call(storagePriceSettingSchema, "/api/storage-price").then((r) => r.price),
  /** Sets the price per GB (null clears it); the server writes it to the settings file. Tells the page (STORAGE_PRICE_EVENT). */
  setStoragePrice: (price: StoragePrice | null) =>
    call(storagePriceSettingSchema, "/api/storage-price", post({ price })).then((r) => {
      window.dispatchEvent(new Event(STORAGE_PRICE_EVENT));
      return r.price;
    }),
};
