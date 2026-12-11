import { describe, expect, it } from "vitest";
import type { Site, SiteBundle } from "../../../shared/modules/sharepoint/model";
import { activeSince, carryOver, siteFromUrl } from "./listing";

const site = (over: Partial<Site> = {}): Site => ({ ...siteFromUrl("https://contoso.sharepoint.com/sites/finance"), ...over });

describe("activeSince", () => {
  it("rescans a site that was never scanned or that changed on or after the scan day", () => {
    expect(activeSince(null, null)).toBe(true);
    expect(activeSince("2026-12-01", "2026-12-01T09:00:00Z")).toBe(true);
    expect(activeSince("2026-12-05", "2026-12-01T09:00:00Z")).toBe(true);
  });

  it("keeps a site with no activity since the scan", () => {
    expect(activeSince("2026-11-30", "2026-12-01T09:00:00Z")).toBe(false);
    expect(activeSince(null, "2026-12-01T09:00:00Z")).toBe(false);
  });
});

describe("carryOver", () => {
  const old: SiteBundle = {
    site: site({ title: "Finance", readability: "full", owners: [{ name: "Ada", email: "ada@contoso.example" }], lastActivity: "2026-11-01" }),
    links: [{ id: "l1", siteId: "x", itemId: "i1", itemPath: "/Budget.xlsx", isFolder: false, scope: "anonymous", type: "view", expires: null, hasPassword: false, recipients: 0 }],
    broad: [],
    labels: [],
  };

  it("keeps earlier results for a quiet site and takes report numbers from the new report", () => {
    const fromReport = site({ lastActivity: "2026-11-01", storageBytes: 999, readability: "pending" });
    const r = carryOver(fromReport, { bundle: old, scannedAt: "2026-12-01T09:00:00Z" });
    expect(r.scannedAt).toBe("2026-12-01T09:00:00Z");
    expect(r.bundle.links).toHaveLength(1);
    expect(r.bundle.site).toMatchObject({ readability: "full", title: "Finance", storageBytes: 999 });
  });

  it("waits for a scan when the site changed or was named, and keeps its earlier findings until then", () => {
    const busy = site({ lastActivity: "2026-12-03", readability: "pending" });
    const due = carryOver(busy, { bundle: old, scannedAt: "2026-12-01T09:00:00Z" });
    expect(due).toMatchObject({ scannedAt: "2026-12-01T09:00:00Z", bundle: { site: { readability: "pending", title: "Finance" } } });
    expect(due.bundle.links).toHaveLength(1);
    const named = carryOver(site({ lastActivity: "2026-11-01" }), { bundle: old, scannedAt: "2026-12-01T09:00:00Z" }, true);
    expect([named.bundle.site.readability, named.bundle.links.length]).toEqual(["pending", 1]);
  });

  it("starts empty when the site was never read or has no earlier run", () => {
    const pendingBefore = { ...old, site: { ...old.site, readability: "pending" as const } };
    expect(carryOver(site({ lastActivity: "2026-11-01" }), { bundle: pendingBefore, scannedAt: null })).toMatchObject({ scannedAt: null, bundle: { links: [] } });
    expect(carryOver(site(), null).bundle.site.readability).toBe("pending");
  });
});

describe("siteFromUrl", () => {
  it("makes a site that waits for its scan, keyed like report sites", () => {
    const s = siteFromUrl("https://contoso.sharepoint.com/sites/new");
    expect(s.readability).toBe("pending");
    expect(s.id).toBe(siteFromUrl("https://CONTOSO.sharepoint.com/sites/new/").id);
  });
});
