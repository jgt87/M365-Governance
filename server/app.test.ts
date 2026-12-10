import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, realpathSync, writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHandler } from "./app";
import { buildStaticIndex } from "./http/static";
import { demoSource } from "./runtime";

let server: Server;
let base: string;
let port: number;

beforeAll(async () => {
  const dist = realpathSync(mkdtempSync(path.join(os.tmpdir(), "m365gov-dist-")));
  mkdirSync(path.join(dist, "assets"));
  writeFileSync(path.join(dist, "index.html"), "<!doctype html><title>M365 Governance</title>");
  writeFileSync(path.join(dist, "assets", "app.js"), "export {}");
  const files = await buildStaticIndex(dist);
  server = createServer((req, res) => handler(req, res));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as AddressInfo).port;
  base = `http://127.0.0.1:${port}`;
  const refuse = async (): Promise<never> => { throw new Error("off"); };
  const handler = createHandler({
    ports: [port], demo: true, snapshots: demoSource(), files, user: () => null,
    job: () => ({ status: "idle", phase: "", done: 0, total: 0, startedAt: null, snapshotId: null, error: null }),
    signIn: refuse, signOut: refuse, startCollect: () => { throw new Error("off"); },
  });
});

afterAll(async () => {
  await new Promise((r) => server.close(r));
});

describe("app routes", () => {
  it("serves status and the demo snapshot", async () => {
    expect(await (await fetch(`${base}/api/status`)).json()).toMatchObject({ demo: true, user: null });
    const list = (await (await fetch(`${base}/api/snapshots`)).json()) as { items: { id: string }[] };
    const snap = (await (await fetch(`${base}/api/snapshots/${list.items[0]!.id}`)).json()) as { sites: unknown[] };
    expect(snap.sites.length).toBeGreaterThan(0);
  });

  it("refuses POST without the app header or from another origin", async () => {
    expect((await fetch(`${base}/api/collect`, { method: "POST" })).status).toBe(403);
    const r = await fetch(`${base}/api/collect`, { method: "POST", headers: { "X-M365Gov": "1", Origin: "http://localhost.evil.example" } });
    expect(r.status).toBe(403);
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
