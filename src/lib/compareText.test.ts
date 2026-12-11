import { describe, expect, it } from "vitest";
import { compareText } from "./compareText";

describe("compareText", () => {
  it("names the earlier run", () => {
    expect(compareText({ status: "ready", id: "2026-11-24T090000Z", startedAt: "2026-11-24T09:00:00.000Z" })).toMatch(/^Compared with the run of 24 Nov 2026, /);
  });
  it("says why nothing is compared", () => {
    expect(compareText({ status: "first", id: null, startedAt: null })).toMatch(/nothing to compare with yet/);
    expect(compareText({ status: "unfinished", id: null, startedAt: null })).toMatch(/has not ended/);
  });
});
