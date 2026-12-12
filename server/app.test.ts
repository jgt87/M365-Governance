import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Tenant } from "../shared/tenant";
import { mkdtempSync, realpathSync, writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ModuleId } from "../shared/model";
import type { CollectRequest } from "../shared/registry";
import { createHandler, parseCollect, parsePsModule, parseRowQuery, parseSetModules, parseStoragePrice, type JobState } from "./app";
import { buildStaticIndex } from "./http/static";
import { demoPsSession } from "./powershell/demoSession";
import { demoRun } from "./store/demoRun";
import { MemoryRunSource } from "./store/runStore";
import { storagePriceDeps } from "./storagePriceSetting";

let server: Server;
let base: string;
const run = demoRun();
const runId = run.meta().id;
const asked: CollectRequest[] = [];
const setTo: (string | null)[] = [];
const APP_ID = "11111111-2222-4333-8444-555555555555";
const IDLE: JobState = { status: "idle", phase: "", done: 0, total: 0, startedAt: null, runId: null, error: null };
let modulesOn: ModuleId[] = ["sharepoint"];
/** Whether the fake has a run to stop, and how often the route asked it to. */
let running = false;
let stops = 0;
let tenantNow: Tenant = { name: null, id: null };

beforeAll(async () => {
  const dist = realpathSync(mkdtempSync(path.join(os.tmpdir(), "m365gov-dist-")));
  mkdirSync(path.join(dist, "assets"));
  writeFileSync(path.join(dist, "index.html"), "<!doctype html><title>M365 Governance</title>");
  writeFileSync(path.join(dist, "assets", "app.js"), "export {}");
  const files = await buildStaticIndex(dist);
  server = createServer((req, res) => handler(req, res));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  base = `http://127.0.0.1:${port}`;
  const refuse = async (): Promise<never> => { throw new Error("off"); };
  const handler = createHandler({
    ports: [port], demo: true, modules: () => modulesOn, setModules: async (m) => (modulesOn = m), runs: new MemoryRunSource(run), files, user: () => null, job: () => IDLE, resumable: () => false,
    signIn: refuse, cancelSignIn: async () => false, signOut: refuse, startCollect: (r) => { asked.push(r); return IDLE; },
    tenant: () => tenantNow, setTenant: async (t) => { const switched = t.id !== tenantNow.id; tenantNow = t; return { tenant: t, switched }; },
    stopCollect: () => { stops++; return running; },
    app: () => ({ mode: "public", clientId: null, tenantId: null }),
    findApps: async () => [{ clientId: APP_ID, name: "M365 Governance", fits: true }],
    setApp: async (clientId) => { setTo.push(clientId); return { mode: clientId ? "own" : "public", clientId, tenantId: null }; },
    probe: async () => [{ module: "sharepoint", name: "A", status: 200, count: 3, more: false, error: null }],
    ...storagePriceDeps(null),
    powershell: demoPsSession(),
  });
});

afterAll(async () => {
  await new Promise((r) => server.close(r));
  run.close();
});

const post = (url: string, body: unknown) => fetch(`${base}${url}`, { method: "POST", headers: { "X-M365Gov": "1", Origin: base, "Content-Type": "application/json" }, body: JSON.stringify(body) });

describe("app routes", () => {
  it("serves status, the run list, a run and one page of rows", async () => {
    expect(await (await fetch(`${base}/api/status`)).json()).toMatchObject({ demo: true, modules: ["sharepoint"], user: null, resumable: false });
    const list = (await (await fetch(`${base}/api/runs`)).json()) as { items: { id: string }[] };
    expect(list.items.map((r) => r.id)).toEqual([runId]);
    const detail = (await (await fetch(`${base}/api/runs/${runId}`)).json()) as { coverage: { sharepoint: { total: number } } };
    expect(detail.coverage.sharepoint.total).toBe(20);
    const page = (await (await fetch(`${base}/api/runs/${runId}/rows?view=sharepoint/sites&limit=5&sort=site&dir=asc`)).json()) as { total: number; rows: unknown[] };
    expect(page.total).toBe(20);
    expect(page.rows).toHaveLength(5);
    const groups = (await (await fetch(`${base}/api/runs/${runId}/groups?view=findings&limit=5`)).json()) as { total: number; groups: { itemId: string; rows: number }[] };
    expect(groups.groups).toHaveLength(5);
    const one = groups.groups[0]!;
    const rows = (await (await fetch(`${base}/api/runs/${runId}/rows?view=findings&module=sharepoint&item=${encodeURIComponent(one.itemId)}`)).json()) as { total: number };
    expect(rows.total).toBe(one.rows);
    expect((await fetch(`${base}/api/runs/${runId}/groups?view=sharepoint/sites`)).status).toBe(400);
  });

  it("refuses a sort key that is not a column, and bad parameters", async () => {
    expect((await fetch(`${base}/api/runs/${runId}/rows?view=sharepoint/sites&sort=cells`)).status).toBe(400);
    expect((await fetch(`${base}/api/runs/${runId}/rows?view=nope`)).status).toBe(400);
    expect((await fetch(`${base}/api/runs/${runId}/rows?view=sharepoint/sites&levels=critical`)).status).toBe(400);
    expect((await fetch(`${base}/api/runs/2026-01-01T000000Z/rows?view=sharepoint/sites`)).status).toBe(404);
  });

  it("exports the matching rows as formula-safe CSV", async () => {
    const r = await fetch(`${base}/api/runs/${runId}/export?view=sharepoint/sites&q=finance`);
    expect(r.headers.get("content-type")).toContain("text/csv");
    expect(r.headers.get("content-disposition")).toContain(`Sites-${runId}.csv`);
    const lines = (await r.text()).trim().split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('"Finance"');
  });

  it("returns one item with its findings, and 404 for an unknown item or module", async () => {
    const d = (await (await fetch(`${base}/api/runs/${runId}/items/sharepoint/site-01`)).json()) as { module: string; bundle: { site: { id: string } }; findings: unknown[] };
    expect(d.module).toBe("sharepoint");
    expect(d.bundle.site.id).toBe("site-01");
    expect((await fetch(`${base}/api/runs/${runId}/items/sharepoint/nope`)).status).toBe(404);
    expect((await fetch(`${base}/api/runs/${runId}/items/teams/site-01`)).status).toBe(404);
  });

  it("starts a scan of selected sites only with valid SharePoint addresses", async () => {
    const finance = { selected: { sharepoint: ["https://contoso.sharepoint.com/sites/finance"] } };
    expect((await post("/api/collect", finance)).status).toBe(202);
    expect(asked.at(-1)).toEqual(finance);
    for (const bad of [["http://contoso.sharepoint.com/sites/a"], ["https://evil.example/sites/a"], ["javascript:alert(1)"], []]) {
      expect((await post("/api/collect", { selected: { sharepoint: bad } })).status, String(bad)).toBe(400);
    }
    expect((await post("/api/collect", {})).status).toBe(202);
  });

  it("shows the app the sign-in uses, lists app registrations and sets one by a valid client ID only", async () => {
    expect(await (await fetch(`${base}/api/status`)).json()).toMatchObject({ app: { mode: "public", clientId: null } });
    expect(await (await post("/api/app/registrations", {})).json()).toEqual({ items: [{ clientId: APP_ID, name: "M365 Governance", fits: true }] });
    expect(await (await post("/api/app", { clientId: APP_ID })).json()).toMatchObject({ mode: "own", clientId: APP_ID });
    expect((await post("/api/app", { clientId: null })).status).toBe(200);
    for (const bad of ["", "not-an-id", `${APP_ID}\nM365GOV_DEMO=1`, 42]) expect((await post("/api/app", { clientId: bad })).status, String(bad)).toBe(400);
    expect(setTo).toEqual([APP_ID, null]);
    const r = await fetch(`${base}/api/app`, { method: "POST", headers: { Origin: base }, body: JSON.stringify({ clientId: APP_ID }) });
    expect(r.status).toBe(403);
  });

  it("turns modules on and off: known ids, at least one, in registry order; status follows", async () => {
    expect(await (await post("/api/modules", { modules: ["licenses", "sharepoint", "licenses"] })).json()).toEqual({ modules: ["sharepoint", "licenses"] });
    expect(await (await fetch(`${base}/api/status`)).json()).toMatchObject({ modules: ["sharepoint", "licenses"] });
    for (const bad of [[], ["exchange"], "sharepoint", null]) expect((await post("/api/modules", { modules: bad })).status, String(bad)).toBe(400);
    expect(parseSetModules({ modules: ["licenses"] })).toEqual(["licenses"]);
    expect((await post("/api/modules", { modules: ["sharepoint"] })).status).toBe(200);
    expect(modulesOn).toEqual(["sharepoint"]);
  });

  it("sets the tenant: a space before or after is refused, not trimmed; the status reads it back", async () => {
    const id = "1a2b3c4d-0000-4000-8000-123456789abc";
    for (const bad of [{ name: " contoso", id: null }, { name: "contoso ", id: null }, { name: null, id: ` ${id}` }, { name: null, id: `${id} ` }, { name: "a.b", id: null }, {}]) {
      expect((await post("/api/tenant", bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect(tenantNow).toEqual({ name: null, id: null });
    expect(await (await post("/api/tenant", { name: "contoso", id })).json()).toEqual({ tenant: { name: "contoso", id }, switched: true });
    expect(((await (await fetch(`${base}/api/status`)).json()) as { tenant: Tenant }).tenant).toEqual({ name: "contoso", id });
  });

  it("sets and clears the storage price: checked with the schema, guarded, read back", async () => {
    const read = async () => (await (await fetch(`${base}/api/storage-price`)).json()) as unknown;
    expect(await read()).toEqual({ price: null });
    expect(await (await post("/api/storage-price", { price: { perGb: 0.2, currency: " EUR " } })).json()).toEqual({ price: { perGb: 0.2, currency: "EUR" } });
    expect(await read()).toEqual({ price: { perGb: 0.2, currency: "EUR" } });
    for (const bad of [{ perGb: -1, currency: "EUR" }, { perGb: "1", currency: "EUR" }, { perGb: 1, currency: "" }, { perGb: 1, currency: "<script>" }, { perGb: 1 }]) {
      expect((await post("/api/storage-price", { price: bad })).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await post("/api/storage-price", {})).status).toBe(400);
    const unguarded = await fetch(`${base}/api/storage-price`, { method: "POST", headers: { Origin: base }, body: JSON.stringify({ price: null }) });
    expect(unguarded.status).toBe(403);
    expect(parseStoragePrice({ price: null })).toBeNull();
    expect(await (await post("/api/storage-price", { price: null })).json()).toEqual({ price: null });
  });

  it("tests the other list sources only on a guarded POST", async () => {
    expect(await (await post("/api/probe", {})).json()).toEqual({ results: [{ module: "sharepoint", name: "A", status: 200, count: 3, more: false, error: null }] });
    expect((await fetch(`${base}/api/probe`, { method: "POST" })).status).toBe(403);
  });

  it("refuses a module that is off or unknown", () => {
    expect(() => parseCollect({ modules: ["sharepoint"] }, [])).toThrow(/off: sharepoint/);
    expect(() => parseCollect({ selected: { sharepoint: ["https://contoso.sharepoint.com/sites/a"] } }, [])).toThrow(/off/);
    expect(() => parseCollect({ modules: ["teams"] }, ["sharepoint"])).toThrow();
    expect(parseCollect({}, ["sharepoint"])).toEqual({});
  });

  it("shows the PowerShell status and connects or disconnects a listed module only, on a guarded POST", async () => {
    const status = (await (await fetch(`${base}/api/powershell/status`)).json()) as { state: string; connected: { module: string }[] };
    expect(status.state).toBe("connected");
    expect(status.connected.map((c) => c.module)).toEqual(["sharepoint", "exchange", "teams"]);
    const checked = await post("/api/powershell/check", {});
    expect(checked.status).toBe(200);
    expect(((await checked.json()) as { modules: { installed: boolean }[] }).modules.map((m) => m.installed)).toEqual([true, true, true]);
    expect((await fetch(`${base}/api/powershell/check`, { method: "POST" })).status).toBe(403);
    expect((await post("/api/powershell/connect", { module: "exchange" })).status).toBe(200);
    expect((await post("/api/powershell/disconnect", { module: "sharepoint" })).status).toBe(200);
    for (const route of ["connect", "disconnect"]) {
      expect((await fetch(`${base}/api/powershell/${route}`, { method: "POST", body: JSON.stringify({ module: "exchange" }) })).status).toBe(403);
      expect((await post(`/api/powershell/${route}`, { module: "purview" })).status).toBe(400);
      expect((await post(`/api/powershell/${route}`, { module: "Set-SPOTenant" })).status).toBe(400);
      expect((await post(`/api/powershell/${route}`, {})).status).toBe(400);
    }
    expect(() => parsePsModule({ module: "exchange; Remove-Mailbox" })).toThrow(/sharepoint, exchange, teams/);
  });

  it("refuses POST without the app header or from another origin", async () => {
    expect((await fetch(`${base}/api/collect`, { method: "POST" })).status).toBe(403);
    const r = await fetch(`${base}/api/collect`, { method: "POST", headers: { "X-M365Gov": "1", Origin: "http://localhost.evil.example" } });
    expect(r.status).toBe(403);
  });

  it("stops a running collection: 403 without the app header or from another origin, 409 when none runs, 202 when one runs", async () => {
    const before = stops;
    expect((await fetch(`${base}/api/collect/stop`, { method: "POST" })).status).toBe(403);
    expect((await fetch(`${base}/api/collect/stop`, { method: "POST", headers: { "X-M365Gov": "1", Origin: "http://localhost.evil.example" } })).status).toBe(403);
    expect(stops).toBe(before);
    running = false;
    expect((await post("/api/collect/stop", {})).status).toBe(409);
    running = true;
    const r = await post("/api/collect/stop", {});
    expect(r.status).toBe(202);
    expect(await r.json()).toMatchObject({ job: { status: "idle" } });
    expect(stops).toBe(before + 2);
    running = false;
  });

  it("serves only allow-listed static files", async () => {
    expect((await fetch(`${base}/`)).status).toBe(200);
    expect((await fetch(`${base}/assets/app.js`)).status).toBe(200);
    for (const p of ["/..%2Fpackage.json", "/assets/..%2F..%2Fpackage.json", "/src/main.tsx", "/server/index.ts", "/.env"]) {
      expect((await fetch(`${base}${p}`)).status, p).toBe(404);
    }
  });

  it("sets security headers and returns 404 for unknown API routes", async () => {
    const r = await fetch(`${base}/api/nope`);
    expect(r.status).toBe(404);
    expect(r.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
  });
});

describe("parseRowQuery", () => {
  it("fills defaults and keeps hostile text as data", () => {
    const q = parseRowQuery(new URLSearchParams({ view: "sharepoint/links", q: "'; DROP TABLE rows; --" }));
    expect(q).toMatchObject({ view: "sharepoint/links", text: "'; DROP TABLE rows; --", sort: "risk", dir: "desc", offset: 0, limit: 100, levels: [] });
    expect(run.rows(q).total).toBe(0);
    expect(run.detail().totals["sharepoint/links"]).toBeGreaterThan(0);
  });

  it("takes group sort keys only for group rows, and module with item only together", () => {
    expect(parseRowQuery(new URLSearchParams({ view: "findings", sort: "rows" }), true).sort).toBe("rows");
    expect(() => parseRowQuery(new URLSearchParams({ view: "findings", sort: "rows" }))).toThrow(/sort/);
    expect(() => parseRowQuery(new URLSearchParams({ view: "findings", sort: "target" }), true)).toThrow(/sort/);
    expect(() => parseRowQuery(new URLSearchParams({ view: "sharepoint/sites" }), true)).toThrow(/sort/);
    expect(parseRowQuery(new URLSearchParams({ view: "findings", module: "sharepoint", item: "site-01" })).item).toEqual({ module: "sharepoint", id: "site-01" });
    expect(() => parseRowQuery(new URLSearchParams({ view: "findings", item: "site-01" }))).toThrow(/together/);
  });
});
