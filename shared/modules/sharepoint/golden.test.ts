// Golden test for the move to modules (tasks/todo.md, modules item 6): the rows and findings the
// SharePoint code builds for the demo tenant, as plain tuples, hashed. The hashes were taken
// before the move. Intended changes are undone in `canon` and named here, nowhere else:
// - a row's `siteId` is now `itemId`;
// - a findings row's key starts with "sharepoint:", and its cell "site" is now "item".
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { findingRows, type Row } from "../../rows";
import { demoTenant } from "./demo";
import { bundlesOf } from "./model";
import { rowsForBundle } from "./rows";
import { RULES } from "./rules";

const VIEWS = ["sites", "links", "access", "labels"] as const;
const START = Date.parse("2026-12-01T09:00:00Z");

/** A row as a tuple: key, item id, level, cells sorted by key. */
function canon(r: Row): unknown[] {
  return [r.key, r.itemId, r.level, Object.entries(r.cells).sort(([a], [b]) => a.localeCompare(b))];
}

/** A findings row in its shape before the move. */
function oldFinding(r: Row): Row {
  const { item, ...cells } = r.cells;
  return { ...r, key: r.key.replace(/^sharepoint:/, ""), cells: { ...cells, site: item ?? null } };
}

function golden(seed: number): string {
  const t = demoTenant(seed, START, 40);
  const now = Date.parse(t.startedAt);
  const out = bundlesOf(t).map((b) => {
    const { findings, rows } = rowsForBundle(b, now);
    const fRows = findingRows("sharepoint", findings, b.site.title, RULES).map(oldFinding);
    return [findings.map((f) => [f.id, f.kind, f.level, f.target, f.count]), [fRows.map(canon), ...VIEWS.map((v) => rows[v].map(canon))]];
  });
  return createHash("sha256").update(JSON.stringify(out)).digest("hex").slice(0, 16);
}

describe("golden rows and findings (SharePoint, demo tenant)", () => {
  it("are the same as before the move to modules", () => {
    expect([1, 7, 42].map(golden)).toEqual(["87be9af3e1b8ff34", "3e6343eaa0779a85", "6a67c3b282a45f50"]);
  });
});
