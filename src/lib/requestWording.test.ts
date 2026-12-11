import { describe, expect, it } from "vitest";
import type { Requests } from "../../shared/model";
import { FAILURE_WORDS, failureKind, moreKindsText, requestsLine, statusText } from "./requestWording";

const none: Requests = { failed: 0, retried: 0, kinds: 0, top: [] };

describe("requestWording", () => {
  it("sorts each status into a kind with a cause and a fix", () => {
    expect([401, 403, 404, 429, 503, 500, 502, 504, 400, null].map(failureKind)).toEqual(["access", "access", "missing", "busy", "busy", "fault", "fault", "fault", "other", "network"]);
    for (const w of Object.values(FAILURE_WORDS)) expect(w.cause.length * w.fix.length).toBeGreaterThan(0);
  });

  it("says nothing when no request failed", () => {
    expect(requestsLine(none)).toBeNull();
  });

  it("counts failed and retried requests", () => {
    expect(requestsLine({ ...none, failed: 1 })).toBe("1 request failed.");
    expect(requestsLine({ ...none, failed: 1200, retried: 3 })).toBe("1,200 requests failed, 3 retried.");
    expect(requestsLine({ ...none, retried: 1 })).toBe("1 request retried.");
  });

  it("names the status and the kinds not listed", () => {
    expect([statusText({ status: 403 }), statusText({ status: null })]).toEqual(["403", "No answer"]);
    expect(moreKindsText({ ...none, kinds: 2, top: [] })).toBe("2 more kinds of request are not listed.");
    expect(moreKindsText(none)).toBeNull();
  });
});
