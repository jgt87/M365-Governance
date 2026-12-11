import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { csvRows, skuChanges, skuNames } from "./skus.mjs";

const HEAD = "Product_Display_Name,String_Id,GUID,Service_Plan_Name,Service_Plan_Id,Service_Plans_Included_Friendly_Names";
const ID = "05E9A617-0261-4CEE-BB44-138D3EF5D965";

describe("product list", () => {
  it("reads quoted fields with commas, quotes and line breaks", () => {
    expect(csvRows('a,"b, c","d ""e""\nf"\r\ng,h')).toEqual([["a", "b, c", 'd "e"\nf'], ["g", "h"]]);
  });

  it("keeps one entry per product, by lower-case skuId, and skips lines without a GUID", () => {
    const text = `﻿${HEAD}\r\n"Microsoft 365 E3",SPE_E3,${ID},EXCHANGE_S_ENTERPRISE,x,Exchange\r\n"Microsoft 365 E3",SPE_E3,${ID},TEAMS1,y,Teams\r\nbroken,X,not-a-guid,,,\r\n`;
    expect(skuNames(text)).toEqual({ [ID.toLowerCase()]: { code: "SPE_E3", name: "Microsoft 365 E3" } });
  });

  it("lists products added, removed and renamed by a refresh", () => {
    const before = { a: { code: "A", name: "Old" }, b: { code: "B", name: "Gone" }, c: { code: "C", name: "Same" } };
    const after = { a: { code: "A", name: "New" }, c: { code: "C", name: "Same" }, d: { code: "D", name: "Added" } };
    expect(skuChanges(before, after)).toEqual({ added: ["d"], removed: ["b"], changed: ["a"] });
  });

  it("the copy in the repo holds a GUID, a code and a name for each product", () => {
    const copy = JSON.parse(readFileSync(new URL("../shared/modules/licenses/skuNames.json", import.meta.url), "utf8"));
    const entries = Object.entries(copy.products);
    expect(entries.length).toBeGreaterThan(100);
    for (const [id, p] of entries) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      expect(typeof p.code).toBe("string");
      expect(p.name.length).toBeGreaterThan(0);
    }
  });

  it("stops when a column is missing, so a changed list does not write an empty copy", () => {
    expect(() => skuNames("Name,Code\r\nx,y\r\n")).toThrow(/Product_Display_Name missing/);
  });
});
