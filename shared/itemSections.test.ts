import { describe, expect, it } from "vitest";
import { groupSummary, safeHref } from "./itemSections";

describe("item sections", () => {
  it("counts a group, and says how many are listed only when some but not all are", () => {
    const g = (count: number, rows: number) => ({ label: ".txt", count, rows: Array.from({ length: rows }, () => [{ text: "a", href: null }]) });
    expect(groupSummary(g(1, 1), "file")).toBe("1 file");
    expect(groupSummary(g(1200, 200), "file")).toBe("1,200 files, the newest 200 listed");
    expect(groupSummary(g(3, 0), "file")).toBe("3 files");
  });

  it("links https only", () => {
    expect(safeHref("https://x.sharepoint.example/a b")).toBe("https://x.sharepoint.example/a%20b");
    for (const bad of ["javascript:alert(1)", "http://x.example", "", "data:text/html,x"]) expect(safeHref(bad)).toBeNull();
  });
});
