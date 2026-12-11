import { describe, expect, it } from "vitest";
import { csvCell, csvFileName, csvHeader, csvLine, toCsv } from "./csv";
import { MODULE_IDS } from "./model";
import { CHANGES_VIEW, collectRequestSchema, FINDINGS_VIEW, isColumn, MODULES, VIEW_DEFS, VIEW_IDS, viewModule } from "./registry";
import { findingRows, levelRank, makeRow, rankLevel, searchText, type Row } from "./rows";

describe("rows", () => {
  it("maps levels to ranks and back, and finds rows by any cell but the risk", () => {
    for (const l of ["high", "medium", "low", null] as const) expect(rankLevel(levelRank(l))).toBe(l);
    const r = makeRow("sharepoint", "k", "s", "high", { site: "Finance", count: 12 });
    expect(r.cells.risk).toBe(3);
    expect(searchText(r)).toBe("finance 12");
  });

  it("names an unknown finding kind by its key", () => {
    const [r] = findingRows("sharepoint", [{ id: "x:s:", kind: "x", level: "low", itemId: "s", target: "", count: 1 }], "Site", {});
    expect(r!.cells.finding).toBe("x");
  });
});

describe("registry", () => {
  it("lists the findings and changes views first, then every module view as module/key", () => {
    expect(VIEW_IDS.slice(0, 2)).toEqual([FINDINGS_VIEW, CHANGES_VIEW]);
    expect(VIEW_IDS).toContain("sharepoint/sites");
    for (const v of VIEW_IDS.slice(2)) expect(MODULE_IDS).toContain(viewModule(v));
    expect(viewModule(FINDINGS_VIEW)).toBeNull();
    expect(viewModule(CHANGES_VIEW)).toBeNull();
    expect(viewModule("nope/sites")).toBeNull();
  });

  it("allows sorting only by a column of the view", () => {
    expect(isColumn("sharepoint/links", "expires")).toBe(true);
    expect(isColumn("sharepoint/links", "cells")).toBe(false);
    expect(isColumn("nope", "risk")).toBe(false);
  });

  it("is total, and each module names its views, rules and item", () => {
    for (const m of MODULE_IDS) {
      const d = MODULES[m];
      expect(d.id).toBe(m);
      expect(Object.keys(d.views).length).toBeGreaterThan(0);
      expect(Object.keys(d.rules).length).toBeGreaterThan(0);
      expect(d.title && d.itemNoun && d.itemLabel).toBeTruthy();
    }
  });

  it("checks named items per module and refuses unknown modules", () => {
    expect(collectRequestSchema.safeParse({ selected: { sharepoint: ["https://contoso.sharepoint.com/sites/a"] } }).success).toBe(true);
    expect(collectRequestSchema.safeParse({ selected: { sharepoint: ["https://evil.example/sites/a"] } }).success).toBe(false);
    expect(collectRequestSchema.safeParse({ selected: { teams: ["x"] } }).success).toBe(false);
    expect(collectRequestSchema.safeParse({ modules: ["nope"] }).success).toBe(false);
    expect(collectRequestSchema.safeParse({}).success).toBe(true);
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

  it("writes the risk as a word and the columns in view order", () => {
    const def = VIEW_DEFS[FINDINGS_VIEW]!;
    expect(csvHeader(def)).toBe('"Risk","Finding","Module","Object","Where","Count"\r\n');
    const r: Row = { key: "k", module: "sharepoint", itemId: "s", level: "high", cells: { risk: 3, finding: "Anyone link", item: "=x", target: null, count: 2 } };
    expect(csvLine(def, r)).toBe('"High","Anyone link","SharePoint","\'=x",,"2"\r\n');
  });

  it("makes safe file names", () => {
    expect(csvFileName("Sharing links", "2026-12-01T090000Z")).toBe("Sharing-links-2026-12-01T090000Z.csv");
  });
});
