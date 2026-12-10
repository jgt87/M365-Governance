import { describe, expect, it } from "vitest";
import { HttpError, mapPool, ReadOnlyClient, retryDelay } from "./client";
import { fakeFetch } from "../../tests/helpers/fakeFetch";

function client(routes: Parameters<typeof fakeFetch>[0]) {
  const f = fakeFetch(routes);
  const waits: number[] = [];
  const c = new ReadOnlyClient({ fetch: f.fetch, token: async (r) => `tok-${r}`, sleep: async (ms) => { waits.push(ms); }, random: () => 0.5 });
  return { c, calls: f.calls, waits };
}

describe("ReadOnlyClient", () => {
  it("sends only GET with a bearer token", async () => {
    const { c, calls } = client({ "https://g.example/a": [{ status: 200, body: { x: 1 } }] });
    expect(await c.get("graph", "https://g.example/a")).toEqual({ x: 1 });
    expect(calls).toEqual([{ url: "https://g.example/a", method: "GET", auth: "Bearer tok-graph" }]);
  });

  it("retries 429 with Retry-After, then succeeds", async () => {
    const { c, waits } = client({ "https://g.example/a": [{ status: 429, headers: { "retry-after": "2" } }, { status: 200, body: { ok: true } }] });
    expect(await c.get("graph", "https://g.example/a")).toEqual({ ok: true });
    expect(waits).toEqual([2000]);
  });

  it("does not retry 403 and reports the message", async () => {
    const { c, calls } = client({ "https://g.example/a": [{ status: 403, body: { error: { code: "x", message: "Access denied" } } }] });
    await expect(c.get("graph", "https://g.example/a")).rejects.toThrow(new HttpError(403, "403: Access denied"));
    expect(calls).toHaveLength(1);
  });

  it("follows Graph and SharePoint next links", async () => {
    const { c } = client({
      "https://g.example/l": [{ status: 200, body: { value: [1, 2], "@odata.nextLink": "https://g.example/l2" } }],
      "https://g.example/l2": [{ status: 200, body: { value: [3], "odata.nextLink": "https://g.example/l3" } }],
      "https://g.example/l3": [{ status: 200, body: { value: [] } }],
    });
    expect(await c.getAll("graph", "https://g.example/l")).toEqual([1, 2, 3]);
  });

  it("caps the wait and uses jittered backoff without Retry-After", () => {
    expect(retryDelay(0, "9999", () => 0)).toBe(60_000);
    expect(retryDelay(2, null, () => 0)).toBe(2000);
    expect(retryDelay(2, null, () => 1)).toBe(4000);
  });

  it("mapPool keeps order and limits concurrency", async () => {
    let active = 0;
    let peak = 0;
    const out = await mapPool([1, 2, 3, 4, 5], 2, async (n) => {
      active++;
      peak = Math.max(peak, active);
      await Promise.resolve();
      active--;
      return n * 10;
    });
    expect(out).toEqual([10, 20, 30, 40, 50]);
    expect(peak).toBe(2);
  });
});
