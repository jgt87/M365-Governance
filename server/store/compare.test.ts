// Comparing a run with the earlier run of its tenant: the changes view and "first seen".
import { describe, expect, it } from "vitest";
import { CHANGE_KEY, CHANGES_VIEW, FIRST_SEEN_KEY } from "../../shared/registry";
import type { Row } from "../../shared/rows";
import { CHANGE_WORD } from "../../shared/words";
import { demoRuns } from "./demoRun";
import type { RowQuery } from "./runDb";
import { MemoryRunSource, withChanges } from "./runStore";

const all = (over: Partial<RowQuery> = {}): RowQuery => ({ view: CHANGES_VIEW, text: "", levels: [], sort: "risk", dir: "desc", offset: 0, limit: 500, ...over });
const byChange = (rows: Row[], word: string) => rows.filter((r) => r.cells[CHANGE_KEY] === word);

describe("compare runs", () => {
  const [latest, earlier] = demoRuns();
  const source = new MemoryRunSource(latest!, earlier!);
  const run = withChanges(source, latest!.meta().id);
  const rows = run.rows(all()).rows;

  it("names the earlier run it compares with", () => {
    expect(run.detail().compare).toEqual({ status: "ready", id: earlier!.meta().id, startedAt: earlier!.meta().startedAt });
  });

  it("lists findings new since the earlier run, first seen in this run", () => {
    const fresh = byChange(rows, CHANGE_WORD.new);
    expect(fresh.length).toBeGreaterThanOrEqual(2);
    for (const r of fresh) expect(r.cells[FIRST_SEEN_KEY]).toBe(run.meta().startedAt);
  });

  it("closes a finding only when its site was read in full; an unread site's finding is not checked", () => {
    const closed = byChange(rows, CHANGE_WORD.closed).map((r) => r.cells.target);
    const unchecked = byChange(rows, CHANGE_WORD.unchecked).map((r) => r.cells.target);
    expect(closed).toContain("/Shared Documents/Archive/budget-2025.xlsx");
    expect(unchecked).toContain("/Shared Documents/Archive/salaries-2025.xlsx");
    expect(closed).not.toContain("/Shared Documents/Archive/salaries-2025.xlsx");
  });

  it("keeps the earlier first-seen date of a finding both runs have", () => {
    const kept = run.rows({ ...all(), view: "findings" }).rows.find((r) => !rows.some((c) => c.key === r.key))!;
    expect(run.firstSeen(kept.key)).toBe(earlier!.meta().startedAt);
  });

  it("shows no changes for the first run of a tenant", () => {
    const first = withChanges(source, earlier!.meta().id);
    expect(first.detail().compare.status).toBe("first");
    expect(first.rows(all()).total).toBe(0);
  });

  it("does the work once: a second call leaves the rows as they are", () => {
    const before = run.rows(all()).total;
    withChanges(source, latest!.meta().id);
    expect(run.rows(all()).total).toBe(before);
  });
});
