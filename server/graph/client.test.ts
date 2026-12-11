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

  it("does not retry or send a request when no token can be had", async () => {
    const f = fakeFetch({ "https://s.example/a": [{ status: 200, body: {} }] });
    const lines: string[] = [];
    let asked = 0;
    const token = async () => { asked++; throw new Error("no SharePoint token"); };
    const c = new ReadOnlyClient({ fetch: f.fetch, token, sleep: async () => {}, random: () => 0.5, log: (l) => lines.push(l) });
    await expect(c.get("sharepoint", "https://s.example/a")).rejects.toThrow("no SharePoint token");
    expect([asked, f.calls.length, lines]).toEqual([1, 0, []]);
  });

  it("reports a request once: retried when a retry got it, failed when it ended in an error", async () => {
    const f = fakeFetch({
      "https://g.example/a": [{ status: 503 }, { status: 502 }, { status: 200, body: {} }],
      "https://g.example/b?$skiptoken=x": [{ status: 403, body: { error: { message: "Access denied" } } }],
      "https://g.example/c": [{ status: 200, body: {} }],
    });
    const events: unknown[] = [];
    const c = new ReadOnlyClient({ fetch: f.fetch, token: async () => "t", sleep: async () => {}, random: () => 0.5, onRequest: (e) => events.push(e) });
    await c.get("graph", "https://g.example/a");
    await expect(c.get("graph", "https://g.example/b?$skiptoken=x")).rejects.toThrow("403");
    await c.get("graph", "https://g.example/c");
    expect(events).toEqual([
      { url: "https://g.example/a", download: false, status: 502, outcome: "retried", tries: 2, message: "502" },
      { url: "https://g.example/b?$skiptoken=x", download: false, status: 403, outcome: "failed", tries: 1, message: "403: Access denied" },
    ]);
  });

  it("follows Graph and SharePoint next links", async () => {
    const { c } = client({
      "https://g.example/l": [{ status: 200, body: { value: [1, 2], "@odata.nextLink": "https://g.example/l2" } }],
      "https://g.example/l2": [{ status: 200, body: { value: [3], "odata.nextLink": "https://g.example/l3" } }],
      "https://g.example/l3": [{ status: 200, body: { value: [] } }],
    });
    expect(await c.getAll("graph", "https://g.example/l")).toEqual([1, 2, 3]);
  });

  it("starts a report again from page one when a later page keeps failing with a 5xx", async () => {
    const refused = { status: 503, body: { error: { message: "The continuation cannot be processed currently. Retry this request." } } };
    const first = { status: 200, body: { value: [1, 2], "@odata.nextLink": "https://g.example/r2" } };
    const { c, calls, waits } = client({
      "https://g.example/r": [first, { status: 200, body: { value: [1, 2], "@odata.nextLink": "https://g.example/r2b" } }],
      "https://g.example/r2": Array(5).fill(refused),
      "https://g.example/r2b": [{ status: 200, body: { value: [3] } }],
    });
    expect(await c.getAllRestarting("graph", "https://g.example/r")).toEqual([1, 2, 3]);
    expect(calls.every((x) => x.method === "GET")).toBe(true);
    expect(waits.at(-1)).toBe(20_000);
  });

  it("gives up after the restarts, and never restarts on a 4xx", async () => {
    const refused = { status: 503, body: {} };
    const { c } = client({ "https://g.example/r": Array(15).fill(refused) });
    await expect(c.getAllRestarting("graph", "https://g.example/r")).rejects.toThrow(HttpError);
    const denied = client({ "https://g.example/d": [{ status: 403, body: {} }] });
    await expect(denied.c.getAllRestarting("graph", "https://g.example/d")).rejects.toThrow("403");
    expect(denied.calls).toHaveLength(1);
  });

  it("reads a report file from its download address, without the token, and logs no address", async () => {
    const lines: string[] = [];
    const f = fakeFetch({
      "https://g.example/r?$format=text/csv&$skiptoken=secret": [{ status: 503, body: {} }, { status: 302, headers: { location: "https://dl.example/data/download/abc" } }],
      "https://dl.example/data/download/abc": [{ status: 500, text: "" }, { status: 200, text: "a,b\n1,2" }],
    });
    const c = new ReadOnlyClient({ fetch: f.fetch, token: async () => "tok", sleep: async () => {}, random: () => 0.5, log: (l) => lines.push(l) });
    expect(await c.getReportFile("https://g.example/r?$format=text/csv&$skiptoken=secret")).toBe("a,b\n1,2");
    expect(f.calls.map((x) => [x.method, x.auth])).toEqual([["GET", "Bearer tok"], ["GET", "Bearer tok"], ["GET", undefined], ["GET", undefined]]);
    expect(lines).toEqual(["503 on GET g.example/r (try 1 of 5)", "500 on GET dl.example (report download address) (try 1 of 2)"]);
  });

  it("asks Graph for a new download address when one keeps failing", async () => {
    const { c, calls, waits } = client({
      "https://g.example/r": [{ status: 302, headers: { location: "https://dl.example/a" } }, { status: 302, headers: { location: "https://dl.example/b" } }],
      "https://dl.example/a": [{ status: 502, text: "" }, { status: 502, text: "" }],
      "https://dl.example/b": [{ status: 200, text: "a,b\n1,2" }],
    });
    expect(await c.getReportFile("https://g.example/r")).toBe("a,b\n1,2");
    expect(calls.map((x) => x.url)).toEqual(["https://g.example/r", "https://dl.example/a", "https://dl.example/a", "https://g.example/r", "https://dl.example/b"]);
    expect(calls.every((x) => x.method === "GET")).toBe(true);
    expect(waits.at(-1)).toBe(20_000);
  });

  it("stops after three download addresses with the last error", async () => {
    const moved = (n: string) => ({ status: 302, headers: { location: `https://dl.example/${n}` } });
    const bad = { status: 502, body: { error: { message: "The request could not be completed." } } };
    const { c, calls } = client({
      "https://g.example/r": [moved("a"), moved("b"), moved("c")],
      "https://dl.example/a": [bad, bad], "https://dl.example/b": [bad, bad], "https://dl.example/c": [bad, bad],
    });
    await expect(c.getReportFile("https://g.example/r")).rejects.toThrow(new HttpError(502, "502: The request could not be completed."));
    expect(calls).toHaveLength(9);
  });

  it("asks for no new download address after a 4xx", async () => {
    const { c, calls } = client({
      "https://g.example/r": [{ status: 302, headers: { location: "https://dl.example/a" } }],
      "https://dl.example/a": [{ status: 403, body: {} }],
    });
    await expect(c.getReportFile("https://g.example/r")).rejects.toThrow("403");
    expect(calls).toHaveLength(2);
  });

  it("refuses a report answer without an https download address", async () => {
    const { c } = client({ "https://g.example/r": [{ status: 302, headers: { location: "http://dl.example/x" } }] });
    await expect(c.getReportFile("https://g.example/r")).rejects.toThrow("no download address");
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
