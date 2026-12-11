import { describe, expect, it } from "vitest";
import { coverageText, hasGaps } from "./coverageText";

const base = { total: 10, full: 10, partial: 0, none: 0, pending: 0, errors: 0, carried: 0, earlier: 0 };
const text = (c: typeof base) => coverageText(c, "site");

describe("coverageText", () => {
  it("says all read when every item was read, counted by the module's noun", () => {
    expect(text(base)).toBe("10 sites: 10 read in full.");
    expect(coverageText({ ...base, total: 1, full: 1 }, "mailbox")).toBe("1 mailbox: 1 read in full.");
    expect(hasGaps(base)).toBe(false);
  });

  it("never lets items that were not read look safe", () => {
    const c = { ...base, full: 5, none: 2, pending: 3, errors: 1 };
    const s = text(c);
    expect(s).toContain("2 not readable");
    expect(s).toContain("3 with a scan due");
    expect(s).toContain("does not mean it is safe");
    expect(s).toContain("1 read error recorded");
    expect(hasGaps(c)).toBe(true);
  });

  it("says how many items show an earlier scan and how many were kept from an earlier run", () => {
    expect(text({ ...base, earlier: 6, carried: 2 })).toBe("10 sites: 10 read in full. 6 show the results of an earlier scan (see Scanned). 2 are not in the latest list and are kept from an earlier run.");
  });

  it("groups large numbers", () => {
    expect(text({ ...base, total: 120000, full: 120000 })).toBe("120,000 sites: 120,000 read in full.");
  });

  it("warns for partly read items without the unknown sentence", () => {
    const c = { ...base, full: 9, partial: 1 };
    expect(text(c)).toBe("10 sites: 9 read in full, 1 partly.");
    expect(hasGaps(c)).toBe(true);
  });
});
