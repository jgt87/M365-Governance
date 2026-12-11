import { describe, expect, it } from "vitest";
import { DAY_MS } from "../../findings";
import { costOf, formatCost, parsePrice, storagePriceSchema, BYTES_PER_GB } from "../../storagePrice";
import { sharepoint } from ".";
import { demoTenant } from "./demo";
import { bundlesOf, type Site } from "./model";
import { rowsForBundle } from "./rows";
import { inactiveState, LIMITS, RULES } from "./rules";
import { NO_PRICE_TEXT, storageCells, tenantStorage, tenantStorageFacts } from "./storage";
import { INACTIVE_WORD, STORAGE_NOT_AVAILABLE } from "./words";

const NOW = Date.parse("2026-12-01T09:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * DAY_MS).toISOString().slice(0, 10);
const t = demoTenant();
const base = t.sites[0]!;
const site = (over: Partial<Site>): Site => ({ ...base, ...over });
const EUR = { perGb: 0.2, currency: "EUR" };

describe("SharePoint storage", () => {
  it("marks a site inactive after the limit, and unknown without an activity date", () => {
    expect(inactiveState(daysAgo(LIMITS.inactiveDays + 1), NOW)).toBe("yes");
    expect(inactiveState(daysAgo(LIMITS.inactiveDays - 1), NOW)).toBe("no");
    expect(inactiveState(null, NOW)).toBe("unknown");
    expect(inactiveState("not a date", NOW)).toBe("unknown");
  });

  it("shows unknown storage as Not available, never 0", () => {
    const c = storageCells(site({ storageBytes: null, lastActivity: null }), NOW);
    expect(c.storage).toBe(STORAGE_NOT_AVAILABLE);
    expect(c.inactive).toBe(INACTIVE_WORD.unknown);
  });

  it("builds one Storage row per site; an inactive site has the inactive finding's level", () => {
    const bundles = bundlesOf(t);
    const rows = bundles.flatMap((b) => rowsForBundle(b, NOW).rows.storage);
    expect(rows.map((r) => r.key)).toEqual(t.sites.map((s) => s.id));
    for (const r of rows) expect(r.level).toBe(r.cells.inactive === INACTIVE_WORD.yes ? RULES.inactive.level : null);
  });

  it("sums the tenant's storage, inactive sites and sites without a value", () => {
    const rows = [
      storageCells(site({ storageBytes: 2 * BYTES_PER_GB, lastActivity: daysAgo(400) }), NOW),
      storageCells(site({ storageBytes: 3 * BYTES_PER_GB, lastActivity: daysAgo(1) }), NOW),
      storageCells(site({ storageBytes: null, lastActivity: daysAgo(400) }), NOW),
    ];
    expect(tenantStorage(rows)).toEqual({ sites: 3, bytes: 5 * BYTES_PER_GB, unknown: 1, inactive: 2, inactiveBytes: 2 * BYTES_PER_GB });
    expect(sharepoint.summaries?.storage?.(rows)).toEqual(tenantStorage(rows));
  });

  it("shows no cost without a price, never 0", () => {
    const s = tenantStorage([storageCells(site({ storageBytes: BYTES_PER_GB, lastActivity: daysAgo(400) }), NOW)]);
    const cost = (p: typeof EUR | null) => Object.fromEntries(tenantStorageFacts(s, p))["Estimated cost"];
    expect(cost(null)).toBe(NO_PRICE_TEXT);
    expect(cost(EUR)).toBe("EUR 0.20 per month; inactive sites EUR 0.20");
  });
});

describe("storage price", () => {
  it("reads a typed price with a comma or point and spaces; refuses the rest", () => {
    expect(parsePrice(" 0,02 ")).toBe(0.02);
    expect(parsePrice("1 200.5")).toBe(1200.5);
    for (const bad of ["", "-1", "1e3", "abc", "1.2.3", "2000000"]) expect(parsePrice(bad), bad).toBeNull();
  });

  it("checks the currency and the price range", () => {
    expect(storagePriceSchema.safeParse({ perGb: 0, currency: "€" }).success).toBe(true);
    for (const bad of [{ perGb: -1, currency: "EUR" }, { perGb: 1, currency: "" }, { perGb: 1, currency: "EUR#x" }, { perGb: 1, currency: "E\nUR" }]) {
      expect(storagePriceSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it("costs storage per GB of 1024³ bytes", () => {
    expect(costOf(10 * BYTES_PER_GB, EUR)).toBeCloseTo(2);
    expect(formatCost(1234.5, EUR)).toBe("EUR 1,234.50");
  });
});
