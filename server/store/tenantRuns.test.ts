import { describe, expect, it } from "vitest";
import type { RunDb } from "./runDb";
import { UnknownRunError, type RunSource } from "./runStore";
import { tenantRuns } from "./tenantRuns";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";

/** A stand-in run: only the fields the filter reads. */
const run = (id: string, tenantId: string, demo = false) => ({ meta: () => ({ id, tenantId, demo }), summary: () => ({ id, demo }) }) as unknown as RunDb;

function source(...runs: RunDb[]): RunSource {
  return {
    list: () => ({ items: runs.map((r) => r.summary()), unreadable: ["broken"] }),
    get: (id) => runs.find((r) => r.meta().id === id) ?? (() => { throw new UnknownRunError("No such run."); })(),
  };
}

describe("tenantRuns", () => {
  const all = source(run("r1", A), run("r2", B.toUpperCase()), run("r3", "demo-tenant", true));

  it("lists and opens only the runs of the current tenant, and the demo runs", () => {
    let current: string | null = A;
    const view = tenantRuns(all, () => current);
    expect(view.list().items.map((s) => s.id)).toEqual(["r1", "r3"]);
    expect(view.list().unreadable).toEqual(["broken"]);
    expect(() => view.get("r2")).toThrow(UnknownRunError);
    current = B;
    expect(view.list().items.map((s) => s.id)).toEqual(["r2", "r3"]);
    expect(view.get("r2").meta().id).toBe("r2");
  });

  it("brings the runs back when the tenant switches back: nothing is deleted", () => {
    let current: string | null = B;
    const view = tenantRuns(all, () => current);
    expect(view.list().items.map((s) => s.id)).not.toContain("r1");
    current = A;
    expect(view.list().items.map((s) => s.id)).toContain("r1");
  });

  it("shows every run when no tenant is known", () => {
    expect(tenantRuns(all, () => null).list().items).toHaveLength(3);
  });
});
