import { describe, expect, it } from "vitest";
import type { RequestEvent } from "../graph/client";
import { RequestLog } from "./requestLog";
import { REQUESTS_SHOWN, RunDb } from "./runDb";

const meta = { id: "r1", demo: false, tenantId: "t", tenantDomain: "contoso.example", startedAt: "2026-12-11T10:00:00.000Z", finishedAt: null, state: "running" as const, scope: "all" as const, modules: ["sharepoint" as const], selected: {}, context: {} };
const at = () => new Date("2026-12-11T10:05:00.000Z");
const ev = (over: Partial<RequestEvent>): RequestEvent => ({ url: "https://graph.microsoft.com/v1.0/sites/a,b,c/drives", download: false, status: 403, outcome: "failed", tries: 1, message: "403: Access denied", ...over });

describe("RequestLog", () => {
  it("keeps events until the run file exists, then counts them per status, place and outcome", () => {
    const log = new RequestLog(at);
    log.record(ev({ url: "https://graph.microsoft.com/v1.0/sites/x,y,z/drives?$skiptoken=secret" }));
    const run = RunDb.create(":memory:", meta);
    expect(run.requests()).toEqual({ failed: 0, retried: 0, kinds: 0, top: [] });
    log.attach(run);
    log.record(ev({}));
    log.record(ev({ status: 503, outcome: "retried", tries: 2, message: "503" }));
    log.record(ev({ status: null, url: "https://reports.office.example/dl/KEY123?sig=s", download: true, tries: 2, message: "fetch failed" }));
    const r = run.requests();
    expect([r.failed, r.retried, r.kinds]).toEqual([3, 1, 3]);
    expect(r.top).toEqual([
      { status: 403, place: "graph.microsoft.com/v1.0/sites/{id}/drives", outcome: "failed", requests: 2, tries: 2, lastAt: "2026-12-11T10:05:00.000Z", message: "403: Access denied" },
      { status: null, place: "reports.office.example (report download address)", outcome: "failed", requests: 1, tries: 2, lastAt: "2026-12-11T10:05:00.000Z", message: "fetch failed" },
      { status: 503, place: "graph.microsoft.com/v1.0/sites/{id}/drives", outcome: "retried", requests: 1, tries: 2, lastAt: "2026-12-11T10:05:00.000Z", message: "503" },
    ]);
    expect(JSON.stringify(r)).not.toMatch(/secret|sig=|KEY123/);
    expect(run.detail().requests).toEqual(r);
  });

  it("lists at most REQUESTS_SHOWN kinds and counts the rest in the totals", () => {
    const run = RunDb.create(":memory:", meta);
    const log = new RequestLog(at);
    log.attach(run);
    for (let i = 0; i < REQUESTS_SHOWN + 5; i++) log.record(ev({ url: `https://graph.microsoft.com/v1.0/part${i}` }));
    const r = run.requests();
    expect([r.failed, r.kinds, r.top.length]).toEqual([REQUESTS_SHOWN + 5, REQUESTS_SHOWN + 5, REQUESTS_SHOWN]);
  });
});
