// Calls to the local server. Responses are checked with the shared schemas before use.
import { z } from "zod";
import { groupsPageSchema, MODULE_IDS, RISK_LEVELS, runDetailSchema, runSummarySchema, rowsPageSchema, type ModuleId, type RiskLevel } from "../../shared/model";
import type { CollectRequest, ViewId } from "../../shared/registry";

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

const statusSchema = z.object({ demo: z.boolean(), modules: z.array(z.enum(MODULE_IDS)), user: z.string().nullable(), job: jobSchema, resumable: z.boolean(), app: appSchema });
export type ServerStatus = z.infer<typeof statusSchema>;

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
  exportUrl: (id: string, r: Omit<RowRequest, "offset" | "limit">) => `${run(id)}/export?${rowParams(r)}`,
  signIn: () => call(z.object({ user: z.string().nullable() }), "/api/signin", post()),
  cancelSignIn: () => call(z.object({ cancelled: z.boolean() }), "/api/signin/cancel", post()),
  signOut: () => call(z.object({ user: z.null() }), "/api/signout", post()),
  /** Every item of the modules that are on (or continue a stopped run), or only the named items. */
  collect: (selected?: CollectRequest["selected"]) => call(jobSchema, "/api/collect", post(selected ? { selected } : {})),
  /** The tenant's app registrations; the sign-in page may ask once for the permission to list them. */
  findApps: () => call(registrationsSchema, "/api/app/registrations", post()),
  /** Signs in with this app registration from now on; null: Microsoft's public app. */
  setApp: (clientId: string | null) => call(appSchema, "/api/app", post({ clientId })),
  /** Turns on these modules and off the others; the server writes them to the settings file. */
  setModules: (modules: ModuleId[]) => call(z.object({ modules: z.array(z.enum(MODULE_IDS)) }), "/api/modules", post({ modules })),
};
