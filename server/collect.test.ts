import { describe, expect, it } from "vitest";
import type { ModuleId } from "../shared/model";
import { runCollection, RunStopped, type CollectDeps } from "./collect";
import type { Collector, ModuleRun } from "./modules/collector";
import { ReadOnlyClient } from "./graph/client";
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

  it("creates no run file when a module's check stops the run", async () => {
    const calls: string[] = [];
    const { d, runs } = deps(calls, { prepare: async () => { throw new RunStopped("names hidden"); } });
    await expect(runCollection(d, { kind: "all", modules: ["sharepoint"] })).rejects.toThrow("names hidden");
    expect(runs).toHaveLength(0);
  });
});
