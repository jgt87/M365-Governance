import { describe, expect, it } from "vitest";
import { findingRows } from "../../rows";
import { SCANNED_KEY } from "../../viewDefs";
import { sharepoint } from ".";
import { demoTenant } from "./demo";
import { bundlesOf } from "./model";
import { rowsForBundle } from "./rows";
import { RULES } from "./rules";
import { SP_VIEWS, type SpViewKey } from "./views";

const t = demoTenant();
const NOW = Date.parse(t.startedAt);
const all = bundlesOf(t).map((b) => ({ b, ...rowsForBundle(b, NOW) }));
const rowsOf = (view: SpViewKey) => all.flatMap((r) => r.rows[view]);

describe("SharePoint rows", () => {
  it("builds one row per record, in the sharepoint module", () => {
    expect(rowsOf("sites").map((r) => r.key)).toEqual(t.sites.map((s) => s.id));
    expect(rowsOf("links")).toHaveLength(t.links.length);
    expect(rowsOf("access")).toHaveLength(t.broad.length);
    expect(rowsOf("labels")).toHaveLength(t.labels.length);
    expect(new Set(all.flatMap((r) => Object.values(r.rows).flat().map((x) => x.module)))).toEqual(new Set(["sharepoint"]));
  });

  it("gives every Anyone link a risk level and marks unreadable sites", () => {
    const anyone = rowsOf("links").filter((r) => r.cells.scope === "Anyone");
    expect(anyone.length).toBeGreaterThan(0);
    expect(anyone.every((r) => r.level === "high")).toBe(true);
    const unread = rowsOf("sites").filter((r) => r.cells.read === "Not readable");
    expect(unread).toHaveLength(t.sites.filter((s) => s.readability === "none").length);
    expect(unread.every((r) => r.level !== null)).toBe(true);
  });

  it("has a cell for every column of every view, but the scan time the run store adds", () => {
    for (const v of Object.keys(SP_VIEWS) as SpViewKey[]) {
      const cols = SP_VIEWS[v].columns.filter((c) => !(v === sharepoint.itemView && c.key === SCANNED_KEY));
      for (const r of rowsOf(v)) for (const c of cols) expect(r.cells, `${v}.${c.key}`).toHaveProperty(c.key);
    }
  });

  it("makes one findings row per finding, keyed by module", () => {
    const rows = all.flatMap((r) => findingRows("sharepoint", r.findings, r.b.site.title, RULES));
    expect(rows.map((r) => r.key).sort()).toEqual(all.flatMap((r) => r.findings.map((f) => `sharepoint:${f.id}`)).sort());
    expect(rows.every((r) => typeof r.cells.finding === "string" && r.cells.item !== undefined)).toBe(true);
  });
});
