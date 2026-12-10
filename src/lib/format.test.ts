import { describe, expect, it } from "vitest";
import { formatBytes, formatCount, formatDate, formatDateTime, formatNumber, formatPercent } from "./format";
import { NO_VALUE } from "./wording";

describe("format", () => {
  it("pluralises counts with grouping", () => {
    expect(formatCount(0, "item")).toBe("0 items");
    expect(formatCount(1, "item")).toBe("1 item");
    expect(formatCount(1200, "site")).toBe("1,200 sites");
    expect(() => formatCount(-1, "item")).toThrow(RangeError);
  });

  it("formats dates in UTC and handles gaps", () => {
    expect(formatDate("2026-12-01")).toBe("1 Dec 2026");
    expect(formatDate(null)).toBe(NO_VALUE);
    expect(formatDate("not a date")).toBe(NO_VALUE);
    expect(formatDateTime("2026-12-01T09:05:00Z", "UTC")).toBe("1 Dec 2026, 09:05");
  });

  it("formats bytes, numbers and percentages", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(50 * 1024 ** 3)).toBe("50 GB");
    expect(formatBytes(null)).toBe(NO_VALUE);
    expect(formatNumber(undefined)).toBe(NO_VALUE);
    expect(formatPercent(1, 3)).toBe("33%");
    expect(formatPercent(1, 0)).toBe(NO_VALUE);
  });
});
