import { describe, expect, it } from "vitest";
import { onedrive } from ".";
import { demoOneDrives } from "./demo";
import { oneDriveBundle, type OneDrive } from "./model";
import { rowsForBundle } from "./rows";
import { findingsForBundle, LIMITS } from "./rules";
import { ONEDRIVE_VIEWS } from "./views";
import { CONCEALED, NOT_AVAILABLE, NOT_IN_DIRECTORY } from "./words";

const NOW = Date.parse("2026-12-01T09:00:00Z");
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW - days * DAY).toISOString().slice(0, 10);
const TB = 1024 ** 4;
const drive = (over: Partial<OneDrive> = {}): OneDrive => ({
  id: "https://demo-tenant-my.sharepoint.example/personal/noor_demo-tenant_example", url: "https://demo-tenant-my.sharepoint.example/personal/noor_demo-tenant_example",
  ownerName: "Noor Visser", ownerUpn: "noor.visser@demo-tenant.example", deleted: false, lastActivity: ago(5), files: 120, activeFiles: 10,
  used: TB / 10, allocated: TB, lookup: "matched", enabled: true, guest: false, ...over,
});
const kinds = (over: Partial<OneDrive>) => findingsForBundle(oneDriveBundle(drive(over)), NOW).map((f) => f.kind);
const cells = (over: Partial<OneDrive>) => rowsForBundle(oneDriveBundle(drive(over)), NOW).rows.onedrives[0]!.cells;

describe("OneDrive rules", () => {
  it("gives no finding for an active OneDrive of an enabled member", () => {
    expect(kinds({})).toEqual([]);
  });

  it("flags a disabled owner only when the OneDrive holds data", () => {
    expect(findingsForBundle(oneDriveBundle(drive({ enabled: false })), NOW)).toMatchObject([{ kind: "ownerDisabled", level: "medium", target: "noor.visser@demo-tenant.example", count: 120 }]);
    expect(kinds({ enabled: false, files: 0, used: 0 })).toEqual([]);
    expect(kinds({ enabled: false, files: null, used: null })).toEqual([]);
  });

  it("flags an owner not in the directory, and a guest owner", () => {
    expect(findingsForBundle(oneDriveBundle(drive({ lookup: "notFound", enabled: null, guest: null })), NOW)).toMatchObject([{ kind: "ownerNotFound", level: "medium" }]);
    expect(findingsForBundle(oneDriveBundle(drive({ guest: true })), NOW)).toMatchObject([{ kind: "guestOwner", level: "low" }]);
  });

  it("never judges an owner the directory was not asked about", () => {
    expect(kinds({ lookup: "notRead", enabled: null, guest: null })).toEqual([]);
    expect(kinds({ lookup: "concealed", enabled: null, guest: null, ownerName: null, ownerUpn: null })).toEqual([]);
  });

  it("flags no activity for the limit, and never on an unknown date", () => {
    expect(findingsForBundle(oneDriveBundle(drive({ lastActivity: ago(LIMITS.inactiveDays + 1) })), NOW)).toMatchObject([{ kind: "inactiveOneDrive", level: "low" }]);
    expect(kinds({ lastActivity: ago(LIMITS.inactiveDays - 1) })).toEqual([]);
    expect(kinds({ lastActivity: null })).toEqual([]);
  });

  it("flags storage above the share of the allocation, and never on an unknown allocation", () => {
    expect(kinds({ used: TB * (LIMITS.fullShare + 0.01) })).toEqual(["storageNearlyFull"]);
    expect(kinds({ used: TB * LIMITS.fullShare })).toEqual([]);
    expect(kinds({ used: TB, allocated: null })).toEqual([]);
    expect(kinds({ used: TB, allocated: 0 })).toEqual([]);
  });

  it("gives a deleted OneDrive no finding", () => {
    expect(kinds({ deleted: true, lookup: "notFound", enabled: null, guest: null, lastActivity: ago(400) })).toEqual([]);
  });

  it("shows unknown values as Not available and hidden ones as concealed, never as zero", () => {
    const unknown = cells({ files: null, activeFiles: null, used: null, allocated: null, lastActivity: null, deleted: null, url: null, lookup: "notRead", enabled: null, guest: null });
    expect([unknown.files, unknown.activeFiles, unknown.used, unknown.allocated, unknown.lastActivity, unknown.deleted, unknown.url, unknown.ownerAccount])
      .toEqual(Array(8).fill(NOT_AVAILABLE));
    const hidden = cells({ ownerName: null, ownerUpn: null, url: null, lookup: "concealed", enabled: null, guest: null });
    expect([hidden.owner, hidden.ownerUpn, hidden.url, hidden.ownerAccount, hidden.ownerType]).toEqual(Array(5).fill(CONCEALED));
    expect(cells({ lookup: "notFound", enabled: null, guest: null }).ownerAccount).toBe(NOT_IN_DIRECTORY);
    expect([cells({}).ownerAccount, cells({ enabled: false }).ownerAccount, cells({ guest: true }).ownerType]).toEqual(["Enabled", "Disabled", "Guest"]);
  });

  it("calls an owner not asked about partly read", () => {
    expect(onedrive.item(oneDriveBundle(drive())).readability).toBe("full");
    expect(onedrive.item(oneDriveBundle(drive({ lookup: "notFound" }))).readability).toBe("full");
    expect(onedrive.item(oneDriveBundle(drive({ lookup: "concealed", ownerName: null, ownerUpn: null, url: null }))).title).toBe(CONCEALED);
    expect(onedrive.item(oneDriveBundle(drive({ lookup: "notRead" }))).readability).toBe("partial");
  });

  it("gives every demo row a cell for each column but the scan time, fires every rule, and stays the same per seed", () => {
    const all = demoOneDrives().map((b) => rowsForBundle(b, NOW));
    for (const [v, def] of Object.entries(ONEDRIVE_VIEWS)) {
      for (const r of all.flatMap((x) => x.rows[v as keyof typeof ONEDRIVE_VIEWS])) {
        for (const c of def.columns.filter((c) => c.key !== "scanned")) expect(r.cells, `${v}.${c.key}`).toHaveProperty(c.key);
      }
    }
    expect(JSON.stringify(demoOneDrives())).toBe(JSON.stringify(demoOneDrives()));
    expect(new Set(all.flatMap((x) => x.findings.map((f) => f.kind)))).toEqual(new Set(Object.keys(onedrive.rules)));
    expect(all.some((x) => x.rows.onedrives[0]!.cells.files === NOT_AVAILABLE)).toBe(true);
    for (const b of demoOneDrives()) expect(onedrive.bundleSchema.parse(b)).toEqual(b);
  });

  it("uses only invented .example addresses in the demo", () => {
    for (const { onedrive: d } of demoOneDrives()) {
      expect(d.ownerUpn).toMatch(/\.example$/);
      expect(new URL(d.url!).hostname).toMatch(/\.example$/);
    }
  });
});
