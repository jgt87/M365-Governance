import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../../shared/demoSnapshot";
import { deriveFindings } from "../../shared/riskModel";
import { csvCell, csvFileName, toCsv } from "./csv";
import { accessRows, filterRows, findingRows, labelRows, linkRows, siteRows, sortRows, type Row } from "./tableModel";

const NOW = Date.parse("2026-12-01T09:00:00Z");
const snap = demoSnapshot();
const findings = deriveFindings(snap, NOW);

const row = (key: string, v: string | number | null): Row => ({ key, siteId: "s", level: null, cells: { v } });

describe("tableModel", () => {
  it("builds one row per source record, keyed by id", () => {
    expect(siteRows(snap, findings).map((r) => r.key)).toEqual(snap.sites.map((s) => s.id));
    expect(linkRows(snap, findings)).toHaveLength(snap.links.length);
    expect(accessRows(snap, findings)).toHaveLength(snap.broad.length);
    expect(labelRows(snap, findings)).toHaveLength(snap.labels.length);
    expect(findingRows(snap, findings)).toHaveLength(findings.length);
  });

  it("gives every Anyone link a risk level", () => {
    const anyone = linkRows(snap, findings).filter((r) => r.cells.scope === "Anyone");
    expect(anyone.length).toBeGreaterThan(0);
    expect(anyone.every((r) => r.level === "high")).toBe(true);
  });

  it("marks sites it could not read", () => {
    const unread = siteRows(snap, findings).filter((r) => r.cells.read === "Not readable");
    expect(unread.length).toBe(snap.sites.filter((s) => s.readability === "none").length);
    expect(unread.every((r) => r.level !== null)).toBe(true);
  });

  it("filters by text and level", () => {
    const rows = siteRows(snap, findings);
    expect(filterRows(rows, "finance").map((r) => r.cells.site)).toEqual(["Finance"]);
    expect(filterRows(rows, "", ["high"]).every((r) => r.level === "high")).toBe(true);
    expect(filterRows(rows, "  ")).toHaveLength(rows.length);
  });

  it("sorts numbers and text, empty values last in both directions", () => {
    const rows = [row("a", 10), row("b", null), row("c", 2), row("d", 10)];
    expect(sortRows(rows, "v", "asc").map((r) => r.key)).toEqual(["c", "a", "d", "b"]);
    expect(sortRows(rows, "v", "desc").map((r) => r.key)).toEqual(["a", "d", "c", "b"]);
    const text = [row("x", "item 10"), row("y", "item 9")];
    expect(sortRows(text, "v", "asc").map((r) => r.key)).toEqual(["y", "x"]);
  });
});

describe("csv", () => {
  it("neutralises formulas and quotes cells", () => {
    for (const bad of ["=1+1", "+cmd", "-2", "@SUM(A1)", "\tx", "\rx"]) expect(csvCell(bad).startsWith(`"'`)).toBe(true);
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(-5)).toBe('"-5"');
    expect(csvCell(null)).toBe("");
    expect(toCsv(["a", "b"], [["x\ny", 1]])).toBe('"a","b"\r\n"x\ny","1"\r\n');
  });

  it("keeps hostile values as data", () => {
    for (const v of ["'", "<script>", "$(id)", "../", "a\r\nb"]) expect(csvCell(v)).toContain(v.replace(/"/g, '""'));
  });

  it("makes safe file names", () => {
    expect(csvFileName("Sharing links", "2026-12-01T090000Z")).toBe("Sharing-links-2026-12-01T090000Z.csv");
  });
});
