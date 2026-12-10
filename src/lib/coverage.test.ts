import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../../shared/demoSnapshot";
import { coverage } from "./coverage";

describe("coverage", () => {
  it("counts sites by readability and adds up to the total", () => {
    const snap = demoSnapshot();
    const c = coverage(snap);
    expect(c.full + c.partial + c.none).toBe(c.total);
    expect(c.none).toBe(snap.sites.filter((s) => s.readability === "none").length);
    expect(c.errors).toBe(snap.errors.length);
  });
});
