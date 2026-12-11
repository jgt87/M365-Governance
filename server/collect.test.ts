import { describe, expect, it } from "vitest";
import { DEMO_START } from "../shared/demoData";
import type { ModuleId } from "../shared/model";
import { demoTenant } from "../shared/modules/sharepoint/demo";
import { bundlesOf } from "../shared/modules/sharepoint/model";
import { runCollection, RunStopped, type CollectDeps } from "./collect";
import type { Collector, ModuleRun } from "./modules/collector";
import { ReadOnlyClient } from "./graph/client";
import { PS_NONE } from "./modules/psNone";
import type { PsReader } from "./powershell/types";
import { RunDb, type RunMeta } from "./store/runDb";

/** A collector that records what the run asked of it. */
function fake(calls: string[], over: Partial<Collector> = {}): Collector {
  return {
    id: "sharepoint",
    graphScopes: [],
    selectionKeys: (raw) => raw.map((r) => r.toLowerCase()),
    prepare: async () => {
      calls.push("prepare");
      return { context: { host: "contoso.sharepoint.com" }, tenantDomain: "contoso.sharepoint.com" };
    },
    list: async (m: ModuleRun) => void calls.push(`list:${JSON.stringify(m.selected)}`),
    scan: async (m: ModuleRun) => void calls.push(`scan:${JSON.stringify(m.selected)}:${m.context.host}`),
    ...over,
  };
}

function deps(calls: string[], over: Partial<Collector> = {}): { d: CollectDeps; runs: RunDb[] } {
  const runs: RunDb[] = [];
  const d: CollectDeps = {
    client: new ReadOnlyClient({ fetch: async () => new Response("{}"), token: async () => "t" }),
    store: { create: (meta: RunMeta) => { const r = RunDb.create(":memory:", meta); runs.push(r); return r; }, previous: () => null },
    tenantId: "tenant", limits: { sitesPerRun: 10, linkItemsPerSite: 10, otherFilesPerSite: 10, parallelSites: 1 },
    setSharePointHost: () => {}, onProgress: () => {}, now: () => new Date("2026-12-10T10:00:00Z"),
    collectors: { sharepoint: fake(calls, over) } as Record<ModuleId, Collector>,
  };
  return { d, runs };
}

describe("runCollection", () => {
  it("prepares, lists and scans each module, then marks the run done", async () => {
    const calls: string[] = [];
    const { d, runs } = deps(calls);
    const id = await runCollection(d, { kind: "all", modules: ["sharepoint"] });
    expect(calls).toEqual(["prepare", "list:null", "scan:null:contoso.sharepoint.com"]);
    expect(runs[0]!.meta()).toMatchObject({ id, state: "done", scope: "all", modules: ["sharepoint"], tenantDomain: "contoso.sharepoint.com", context: { sharepoint: { host: "contoso.sharepoint.com" } } });
  });

  it("passes the named items as the module's keys", async () => {
    const calls: string[] = [];
    const { d, runs } = deps(calls);
    await runCollection(d, { kind: "selected", modules: ["sharepoint"], selected: { sharepoint: ["https://A.example/x"] } });
    expect(calls.slice(1)).toEqual(['list:["https://a.example/x"]', 'scan:["https://a.example/x"]:contoso.sharepoint.com']);
    expect(runs[0]!.meta().selected).toEqual({ sharepoint: ["https://a.example/x"] });
  });

  it("continues a stopped run with the scan only", async () => {
    const calls: string[] = [];
    const { d, runs } = deps(calls, { scan: async () => { throw new Error("gone"); } });
    await expect(runCollection(d, { kind: "all", modules: ["sharepoint"] })).rejects.toThrow("gone");
    expect(runs[0]!.meta().state).toBe("stopped");
    const again = deps(calls);
    calls.length = 0;
    await runCollection(again.d, { kind: "continue", run: runs[0]! });
    expect(calls).toEqual(["prepare", "scan:null:contoso.sharepoint.com"]);
    expect(runs[0]!.meta().state).toBe("done");
  });

  it("starts from the run before: a failed list keeps every earlier site; a listed site replaces its copy", async () => {
    const sites = bundlesOf(demoTenant(7, DEMO_START, 5));
    const earlier = RunDb.create(":memory:", { id: "2026-12-01T100000Z", demo: false, tenantId: "tenant", tenantDomain: "x", startedAt: "2026-12-01T10:00:00.000Z", finishedAt: "2026-12-01T10:05:00.000Z", state: "done", scope: "all", modules: ["sharepoint"], selected: {}, context: {} });
    earlier.putItems("sharepoint", sites, "2026-12-01T10:04:00.000Z");
    const failing = deps([], { list: async () => { throw new Error("502 at Microsoft"); } });
    failing.d.store.previous = () => earlier;
    await expect(runCollection(failing.d, { kind: "all", modules: ["sharepoint"] })).rejects.toThrow("502");
    const stopped = failing.runs[0]!;
    expect([stopped.meta().state, stopped.itemCount("sharepoint"), stopped.coverage("sharepoint").carried]).toEqual(["stopped", 5, 5]);
    expect(stopped.carriedSince("sharepoint", sites[0]!.site.id)).toBe("2026-12-01T10:00:00.000Z");

    const listing = deps([], { list: async (m) => m.run.putItems("sharepoint", [sites[0]!], null) });
    listing.d.store.previous = () => stopped;
    await runCollection(listing.d, { kind: "all", modules: ["sharepoint"] });
    const next = listing.runs[0]!;
    expect([next.itemCount("sharepoint"), next.coverage("sharepoint").carried]).toEqual([5, 4]);
    expect(next.carriedSince("sharepoint", sites[0]!.site.id)).toBeNull();
    // Carried again: the date it was last listed stays the first run's.
    expect(next.carriedSince("sharepoint", sites[1]!.site.id)).toBe("2026-12-01T10:00:00.000Z");
    expect(next.item("sharepoint", sites[1]!.site.id)!.scannedAt).toBe("2026-12-01T10:04:00.000Z");
  });

  it("ends a run the operator stopped as \"stopped\", never done or failed, and starts no further layer; the next collection continues it", async () => {
    const calls: string[] = [];
    const stop = new AbortController();
    const { d, runs } = deps(calls, { list: async () => { calls.push("list"); stop.abort(); } });
    const id = await runCollection({ ...d, signal: stop.signal }, { kind: "all", modules: ["sharepoint"] });
    expect(calls).toEqual(["prepare", "list"]);
    expect(runs[0]!.meta()).toMatchObject({ id, state: "stopped", finishedAt: null });
    calls.length = 0;
    await runCollection(deps(calls).d, { kind: "continue", run: runs[0]! });
    expect(calls).toEqual(["prepare", "scan:null:contoso.sharepoint.com"]);
    expect(runs[0]!.meta().state).toBe("done");
  });

  it("creates no run file when a module's check stops the run", async () => {
    const calls: string[] = [];
    const { d, runs } = deps(calls, { prepare: async () => { throw new RunStopped("names hidden"); } });
    await expect(runCollection(d, { kind: "all", modules: ["sharepoint"] })).rejects.toThrow("names hidden");
    expect(runs).toHaveLength(0);
  });

  it("gives each module a PowerShell reader: the session when given, else one that is not connected", async () => {
    const seen: PsReader[] = [];
    const { d } = deps([], { list: async (m) => void seen.push(m.ps) });
    await runCollection(d, { kind: "all", modules: ["sharepoint"] });
    expect(seen[0]).toBe(PS_NONE);
    expect(PS_NONE.canRead("Get-SPOTenant")).toBe(false);
    expect(PS_NONE.status().state).toBe("off");
    await expect(PS_NONE.get("Get-SPOSite")).rejects.toMatchObject({ kind: "notConnected" });
    const session: PsReader = { ...PS_NONE, canRead: () => true };
    await runCollection({ ...deps([], { list: async (m) => void seen.push(m.ps) }).d, ps: session }, { kind: "all", modules: ["sharepoint"] });
    expect(seen[1]).toBe(session);
  });
});
