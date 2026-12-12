import { describe, expect, it } from "vitest";
import { fakeFetch } from "../tests/helpers/fakeFetch";
import { ReadOnlyClient } from "./graph/client";
import type { Collector } from "./modules/collector";
import { runProbes } from "./probe";

const collector = (probes: Collector["probes"]): Collector => ({ id: "sharepoint", graphScopes: [], selectionKeys: (x) => x, prepare: async () => ({ context: {}, tenantDomain: null }), list: async () => {}, scan: async () => {}, probes });

describe("runProbes", () => {
  it("reads the first page of each source and gives only the status and the count", async () => {
    const f = fakeFetch({
      "https://g.example/a": [{ status: 200, body: { value: [{ webUrl: "https://contoso.example/sites/Secret" }, {}], "@odata.nextLink": "https://g.example/a2" } }],
      "https://g.example/b": [{ status: 403, body: { error: { message: "Access denied" } } }],
    });
    const client = new ReadOnlyClient({ fetch: f.fetch, token: async () => "t", sleep: async () => {} });
    const all = { sharepoint: collector([{ name: "A", url: "https://g.example/a" }, { name: "B", url: "https://g.example/b" }]), licenses: collector(undefined), guests: collector(undefined), groups: collector(undefined), onedrive: collector(undefined), teams: collector(undefined), tenant: collector(undefined) };
    const r = await runProbes(client, ["sharepoint", "licenses"], all);
    expect(r).toEqual([
      { module: "sharepoint", name: "A", status: 200, count: 2, more: true, error: null },
      { module: "sharepoint", name: "B", status: 403, count: null, more: false, error: "403: Access denied" },
    ]);
    expect(JSON.stringify(r)).not.toContain("Secret");
    expect(f.calls.map((c) => c.method)).toEqual(["GET", "GET"]);
  });
});
