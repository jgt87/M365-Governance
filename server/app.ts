// HTTP routes. Every request passes the guard; state-changing routes need the app header and a
// loopback Origin. The API returns JSON (CSV for an export); static files come from the dist/
// allow-list. Query values are checked with schemas; sort keys only from the view's columns.
import { promises as fs } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { csvFileName, csvHeader, csvLine } from "../shared/csv";
import { reportFileName } from "../shared/itemReport";
import { MODULE_IDS, RISK_LEVELS, type ModuleId } from "../shared/model";
import { collectRequestSchema, isColumn, isGroupSort, VIEW_DEFS, VIEW_IDS, type CollectRequest } from "../shared/registry";
import { storagePriceSettingSchema, type StoragePrice } from "../shared/storagePrice";
import { RISK_KEY } from "../shared/viewDefs";
import type { AppRegistration, AppState } from "./auth/appRegistrations";
import { APP_HEADER, refuseReason } from "./http/guard";
import type { StaticFile } from "./http/static";
import type { ProbeResult } from "./probe";
import { TENANT_ID_HELP, TENANT_NAME_HELP, tenantSchema, type Tenant } from "../shared/tenant";
import type { PsControl } from "./powershell/session";
import { PS_MODULES, PsError, type PsModule } from "./powershell/types";
import { reportFor } from "./report";
import { viewSummary } from "./viewSummary";
import type { RowQuery, RunDb } from "./store/runDb";
import { UnknownRunError, withChanges, type RunSource } from "./store/runStore";

export interface JobState {
  status: "idle" | "running" | "done" | "failed";
  phase: string;
  done: number;
  total: number;
  startedAt: string | null;
  runId: string | null;
  error: string | null;
}

/** The static allow-list: a Map in tests, a StaticIndex that follows rebuilds when serving. */
export interface StaticLookup {
  get(urlPath: string): StaticFile | undefined | Promise<StaticFile | undefined>;
}

export interface AppDeps {
  ports: number[];
  demo: boolean;
  /** The modules that are on (M365GOV_MODULES; Settings, Modules can change them). */
  modules: () => ModuleId[];
  /** Turns modules on and off: writes them to the settings file; demo mode keeps them in memory. */
  setModules: (modules: ModuleId[]) => Promise<ModuleId[]>;
  runs: RunSource;
  files: StaticLookup;
  user: () => string | null;
  job: () => JobState;
  /** True when the newest run stopped before its end; a new collection continues it. */
  resumable: () => boolean;
  signIn: () => Promise<string>;
  /** Ends a sign-in that waits for the browser; false when none waits. */
  cancelSignIn: () => Promise<boolean>;
  signOut: () => Promise<void>;
  startCollect: (request: CollectRequest) => JobState;
  /** Stops the running collection after the calls in progress (the run stays "stopped", continued by the next one); false when none runs. */
  stopCollect: () => boolean;
  /** The app the sign-in uses (D-023). */
  app: () => AppState;
  /** The tenant's app registrations (a read; asks for Application.Read.All once). */
  findApps: () => Promise<AppRegistration[]>;
  /** Writes the client ID to the settings file (null: Microsoft's public app) and signs in again. */
  setApp: (clientId: string | null) => Promise<AppState>;
  /** Tests the other list sources of the modules that are on: status and count only (server/probe.ts). */
  probe: () => Promise<ProbeResult[]>;
  /** The price per GB of storage (Settings, Storage); null: none set. */
  storagePrice: () => StoragePrice | null;
  /** Sets the price: writes it to the settings file; demo mode keeps it in memory. */
  setStoragePrice: (price: StoragePrice | null) => Promise<StoragePrice | null>;
  /** The PowerShell session (D-026): its status, and Connect and Disconnect per module. */
  powershell: PsControl;
  /** The tenant name and ID of Settings, Tenant (D-027); null where not set. */
  tenant: () => Tenant;
  /** Writes them to the settings file; a different ID signs out and shows only that tenant's runs. */
  setTenant: (tenant: Tenant) => Promise<{ tenant: Tenant; switched: boolean }>;
}

const psModuleSchema = z.object({ module: z.enum(PS_MODULES) });

/** The PowerShell module to connect or disconnect: one of PS_MODULES only. */
export function parsePsModule(body: unknown): PsModule {
  const p = psModuleSchema.safeParse(body);
  if (!p.success) throw new HttpStatusError(400, `Name a PowerShell module: ${PS_MODULES.join(", ")}.`);
  return p.data.module;
}

/** The storage price to set, or null to clear it; a local setting, nothing reaches the tenant. */
export function parseStoragePrice(body: unknown): StoragePrice | null {
  const p = storagePriceSettingSchema.safeParse(body);
  if (!p.success) throw new HttpStatusError(400, "Enter a price per GB of 0 or more and a currency in letters or a sign, such as EUR or €.");
  return p.data.price;
}

/** The tenant to set: each value valid or null; a space before or after is refused, not trimmed. */
export function parseTenant(body: unknown): Tenant {
  const p = tenantSchema.safeParse(body);
  if (!p.success) throw new HttpStatusError(400, `${TENANT_NAME_HELP} ${TENANT_ID_HELP}`);
  return p.data;
}

const setAppSchema = z.object({ clientId: z.string().uuid().nullable() });

function parseSetApp(body: unknown): string | null {
  const p = setAppSchema.safeParse(body);
  if (!p.success) throw new HttpStatusError(400, "The client ID is not in the form 00000000-0000-0000-0000-000000000000.");
  return p.data.clientId;
}

const setModulesSchema = z.object({ modules: z.array(z.enum(MODULE_IDS)).min(1).max(20) });

/** The modules to turn on: known ids, at least one, each once, in registry order. */
export function parseSetModules(body: unknown): ModuleId[] {
  const p = setModulesSchema.safeParse(body);
  if (!p.success) throw new HttpStatusError(400, "Turn on at least one module.");
  return MODULE_IDS.filter((m) => p.data.modules.includes(m));
}

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
};

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

const MAX_BODY = 1_000_000;

async function readJson(req: IncomingMessage): Promise<unknown> {
  let size = 0;
  const parts: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new HttpStatusError(413, "The request is too large.");
    parts.push(chunk as Buffer);
  }
  const text = Buffer.concat(parts).toString("utf8").trim();
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpStatusError(400, "The request is not valid JSON.");
  }
}

const levelsParam = z
  .string()
  .default("")
  .transform((s) => s.split(",").filter(Boolean))
  .pipe(z.array(z.enum(RISK_LEVELS)).max(RISK_LEVELS.length));

const querySchema = z.object({
  view: z.enum(VIEW_IDS),
  q: z.string().max(200).default(""),
  levels: levelsParam,
  sort: z.string().max(64).default(RISK_KEY),
  dir: z.enum(["asc", "desc"]).default("desc"),
  offset: z.coerce.number().int().min(0).max(10_000_000).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  // One item's rows: a group row opened in a grouped view. Both or neither.
  module: z.enum(MODULE_IDS).optional(),
  item: z.string().min(1).max(1536).optional(),
});

/**
 * A row query from URL parameters. The sort key must be a column of the view, or for group rows
 * one of the group sort keys; anything else is refused (an allow-list).
 */
export function parseRowQuery(params: URLSearchParams, groups = false): RowQuery {
  const p = querySchema.safeParse(Object.fromEntries(params));
  if (!p.success) throw new HttpStatusError(400, `Invalid query: ${p.error.issues.map((i) => i.path.join(".")).join(", ")}.`);
  const v = p.data;
  if (groups ? !isGroupSort(v.view, v.sort) : !isColumn(v.view, v.sort)) throw new HttpStatusError(400, "Invalid query: sort.");
  if ((v.module === undefined) !== (v.item === undefined)) throw new HttpStatusError(400, "Invalid query: module and item go together.");
  const item = v.module !== undefined && v.item !== undefined ? { item: { module: v.module, id: v.item } } : {};
  return { view: v.view, text: v.q, levels: v.levels, sort: v.sort, dir: v.dir, offset: v.offset, limit: v.limit, ...item };
}

/** A run for a route: compared with its earlier run first, so the changes view and "first seen" are there. */
const open = (deps: AppDeps, runId: string): RunDb => withChanges(deps.runs, runId);

function sendCsv(deps: AppDeps, res: ServerResponse, runId: string, q: RowQuery): void {
  const run = open(deps, runId);
  const def = VIEW_DEFS[q.view]!;
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${csvFileName(def.title, runId)}"`,
  });
  res.write(csvHeader(def));
  for (const row of run.eachRow(q)) res.write(csvLine(def, row));
  res.end();
}

interface Ctx {
  deps: AppDeps;
  req: IncomingMessage;
  res: ServerResponse;
  m: RegExpExecArray;
  url: URL;
}

const RUN = "([0-9TZ-]{15,32})";
const MODULE = `(${MODULE_IDS.join("|")})`;

const ROUTES: { method: string; re: RegExp; run: (c: Ctx) => Promise<void> | void }[] = [
  { method: "GET", re: /^\/api\/status$/, run: ({ deps, res }) => send(res, 200, { demo: deps.demo, modules: deps.modules(), user: deps.user(), job: deps.job(), resumable: deps.resumable(), app: deps.app(), tenant: deps.tenant() }) },
  { method: "POST", re: /^\/api\/tenant$/, run: async ({ deps, req, res }) => send(res, 200, await deps.setTenant(parseTenant(await readJson(req)))) },
  { method: "POST", re: /^\/api\/app\/registrations$/, run: async ({ deps, res }) => send(res, 200, { items: await deps.findApps() }) },
  { method: "POST", re: /^\/api\/app$/, run: async ({ deps, req, res }) => send(res, 200, await deps.setApp(parseSetApp(await readJson(req)))) },
  { method: "POST", re: /^\/api\/modules$/, run: async ({ deps, req, res }) => send(res, 200, { modules: await deps.setModules(parseSetModules(await readJson(req))) }) },
  { method: "GET", re: /^\/api\/storage-price$/, run: ({ deps, res }) => send(res, 200, { price: deps.storagePrice() }) },
  { method: "POST", re: /^\/api\/storage-price$/, run: async ({ deps, req, res }) => send(res, 200, { price: await deps.setStoragePrice(parseStoragePrice(await readJson(req))) }) },
  { method: "POST", re: /^\/api\/probe$/, run: async ({ deps, res }) => send(res, 200, { results: await deps.probe() }) },
  { method: "GET", re: /^\/api\/runs$/, run: ({ deps, res }) => send(res, 200, deps.runs.list()) },
  { method: "GET", re: new RegExp(`^/api/runs/${RUN}$`), run: ({ deps, res, m }) => send(res, 200, open(deps, m[1]!).detail()) },
  { method: "GET", re: new RegExp(`^/api/runs/${RUN}/rows$`), run: ({ deps, res, m, url }) => send(res, 200, open(deps, m[1]!).rows(parseRowQuery(url.searchParams))) },
  { method: "GET", re: new RegExp(`^/api/runs/${RUN}/groups$`), run: ({ deps, res, m, url }) => send(res, 200, open(deps, m[1]!).groups(parseRowQuery(url.searchParams, true))) },
  { method: "GET", re: new RegExp(`^/api/runs/${RUN}/summary$`), run: ({ deps, res, m, url }) => sendSummary(deps, res, m[1]!, url.searchParams.get("view") ?? "") },
  { method: "GET", re: new RegExp(`^/api/runs/${RUN}/export$`), run: ({ deps, res, m, url }) => sendCsv(deps, res, m[1]!, { ...parseRowQuery(url.searchParams), offset: 0, limit: 0 }) },
  { method: "GET", re: new RegExp(`^/api/runs/${RUN}/items/${MODULE}/([^/]{1,1536})/report$`), run: ({ deps, res, m }) => sendReport(deps, res, m[1]!, m[2] as ModuleId, decodeURIComponent(m[3]!)) },
  { method: "GET", re: new RegExp(`^/api/runs/${RUN}/items/${MODULE}/([^/]{1,1536})$`), run: ({ deps, res, m }) => itemDetail(deps, res, m[1]!, m[2] as ModuleId, decodeURIComponent(m[3]!)) },
  { method: "POST", re: /^\/api\/signin$/, run: async ({ deps, res }) => send(res, 200, { user: await deps.signIn() }) },
  { method: "POST", re: /^\/api\/signin\/cancel$/, run: async ({ deps, res }) => send(res, 200, { cancelled: await deps.cancelSignIn() }) },
  { method: "POST", re: /^\/api\/signout$/, run: async ({ deps, res }) => { await deps.signOut(); send(res, 200, { user: null }); } },
  { method: "GET", re: /^\/api\/powershell\/status$/, run: ({ deps, res }) => send(res, 200, deps.powershell.status()) },
  { method: "POST", re: /^\/api\/powershell\/check$/, run: async ({ deps, res }) => send(res, 200, await deps.powershell.check()) },
  { method: "POST", re: /^\/api\/powershell\/connect$/, run: async ({ deps, req, res }) => send(res, 200, await deps.powershell.connect(parsePsModule(await readJson(req)))) },
  { method: "POST", re: /^\/api\/powershell\/disconnect$/, run: async ({ deps, req, res }) => send(res, 200, await deps.powershell.disconnect(parsePsModule(await readJson(req)))) },
  { method: "POST", re: /^\/api\/collect$/, run: async ({ deps, req, res }) => send(res, 202, deps.startCollect(parseCollect(await readJson(req), deps.modules()))) },
  { method: "POST", re: /^\/api\/collect\/stop$/, run: ({ deps, res }) => stopCollect(deps, res) },
];

/** 202: the run stops after the calls in progress; the status shows when it has. */
function stopCollect(deps: AppDeps, res: ServerResponse): void {
  if (!deps.stopCollect()) throw new HttpStatusError(409, "No collection run is running.");
  send(res, 202, { job: deps.job() });
}

/** A view's summary over all its rows (ModuleDef.summaries); 404 for a view without one. */
function sendSummary(deps: AppDeps, res: ServerResponse, runId: string, view: string): void {
  const summary = viewSummary(open(deps, runId), view);
  if (summary === undefined) throw new HttpStatusError(404, "This view has no summary.");
  send(res, 200, { summary });
}

function itemDetail(deps: AppDeps, res: ServerResponse, runId: string, module: ModuleId, itemId: string): void {
  const d = open(deps, runId).itemDetail(module, itemId);
  if (!d) throw new HttpStatusError(404, "No such item in this run.");
  send(res, 200, d);
}

/** The item report as a download: attachment, so this origin never shows it as a page. */
function sendReport(deps: AppDeps, res: ServerResponse, runId: string, module: ModuleId, itemId: string): void {
  const r = reportFor(open(deps, runId), module, itemId);
  if (!r) throw new HttpStatusError(404, "No such item in this run.");
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    "Content-Type": "text/html; charset=utf-8",
    "Content-Disposition": `attachment; filename="${reportFileName(r.title, runId)}"`,
  });
  res.end(r.html);
}

/** A collect request, for modules that are on only. */
export function parseCollect(body: unknown, enabled: readonly ModuleId[]): CollectRequest {
  const p = collectRequestSchema.safeParse(body);
  if (!p.success) throw new HttpStatusError(400, p.error.issues[0]?.message ?? "Invalid request.");
  const named = [...(p.data.modules ?? []), ...Object.keys(p.data.selected ?? {})] as ModuleId[];
  const off = named.filter((m) => !enabled.includes(m));
  if (off.length) throw new HttpStatusError(400, `This module is off: ${off.join(", ")}. Turn it on in Settings, Modules.`);
  return p.data;
}

async function serveFile(deps: AppDeps, path: string, res: ServerResponse): Promise<void> {
  const f = await deps.files.get(path);
  if (!f) return send(res, 404, { error: "Not found." });
  res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": f.type });
  res.end(await fs.readFile(f.file));
}

/** Runs the matching API route, else serves a static file. */
async function route(deps: AppDeps, req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const method = req.method ?? "GET";
  for (const r of ROUTES) {
    const m = r.re.exec(url.pathname);
    if (m && r.method === method) return r.run({ deps, req, res, m, url });
  }
  if (url.pathname.startsWith("/api/")) return send(res, 404, { error: "Unknown API route." });
  if (method !== "GET") return send(res, 405, { error: "Method not allowed." });
  return serveFile(deps, url.pathname, res);
}

export function createHandler(deps: AppDeps) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const reason = refuseReason({ method: req.method ?? "GET", origin: req.headers.origin, host: req.headers.host, appHeader: req.headers[APP_HEADER] as string | undefined }, deps.ports);
    if (reason) return send(res, 403, { error: reason });
    try {
      await route(deps, req, res, new URL(req.url ?? "/", "http://127.0.0.1"));
    } catch (err) {
      if (res.headersSent) return void res.end();
      send(res, statusFor(err), { error: err instanceof Error ? err.message : "Request failed." });
    }
  };
}

function statusFor(err: unknown): number {
  if (err instanceof UnknownRunError) return 404;
  if (err instanceof HttpStatusError) return err.status;
  if (err instanceof PsError) return PS_ERROR_STATUS[err.kind];
  return 500;
}

const PS_ERROR_STATUS: Record<PsError["kind"], number> = { refused: 400, notConnected: 409, failed: 502, badOutput: 502 };

/** An error with the HTTP status the API returns for it. */
export class HttpStatusError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
