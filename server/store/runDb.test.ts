import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { MODULE_IDS } from "../../shared/model";
import { demoGroups } from "../../shared/modules/groups/demo";
import { findingsForBundle as groupFindings } from "../../shared/modules/groups/rules";
import { demoGuests } from "../../shared/modules/guests/demo";
import { findingsForBundle as guestFindings } from "../../shared/modules/guests/rules";
import { demoLicenses } from "../../shared/modules/licenses/demo";
import { findingsForBundle as licenseFindings } from "../../shared/modules/licenses/rules";
import { demoOneDrives } from "../../shared/modules/onedrive/demo";
import { findingsForBundle as oneDriveFindings } from "../../shared/modules/onedrive/rules";
import { scanPriority } from "../../shared/modules/sharepoint";
import { demoTenant } from "../../shared/modules/sharepoint/demo";
import { bundlesOf, type SiteBundle } from "../../shared/modules/sharepoint/model";
import { findingsForBundle } from "../../shared/modules/sharepoint/rules";
import { demoTeamsPolicies } from "../../shared/modules/teams/demo";
import { findingsForBundle as teamsFindings } from "../../shared/modules/teams/rules";
import { demoTenantSettings } from "../../shared/modules/tenant/demo";
import { findingsForBundle as tenantFindings } from "../../shared/modules/tenant/rules";
import { demoRun } from "./demoRun";
import { likePattern, RunDb, type RowQuery } from "./runDb";
import { RunStore } from "./runStore";

const t = demoTenant();
const run = demoRun();
const SITES = "sharepoint/sites";
const q = (over: Partial<RowQuery>): RowQuery => ({ view: SITES, text: "", levels: [], sort: "risk", dir: "desc", offset: 0, limit: 100, ...over });
const tmp = realpathSync(mkdtempSync(path.join(os.tmpdir(), "m365gov-runs-")));
afterAll(() => {
  run.close();
  rmSync(tmp, { recursive: true, force: true });
});

describe("RunDb", () => {
  it("holds one row per record, and the same findings as the module's rules", () => {
    const d = run.detail();
    expect(d.totals).toMatchObject({ [SITES]: t.sites.length, "sharepoint/links": t.links.length, "sharepoint/access": t.broad.length, "sharepoint/labels": t.labels.length });
    const now = Date.parse(t.startedAt);
    const lic = demoLicenses(11, now);
    const guests = demoGuests(23, now);
    const groups = demoGroups(31, now);
    const settings = demoTenantSettings(31);
    const drives = demoOneDrives(41, now);
    const teams = demoTeamsPolicies(41);
    const others = lic.flatMap((b) => licenseFindings(b, now)).length + guests.flatMap((b) => guestFindings(b, now)).length + groups.flatMap((b) => groupFindings(b, now)).length + settings.flatMap((b) => tenantFindings(b)).length + drives.flatMap((b) => oneDriveFindings(b, now)).length + teams.flatMap((b) => teamsFindings(b)).length;
    expect(d.totals.findings).toBe(bundlesOf(t).flatMap((b) => findingsForBundle(b, now)).length + others);
    expect(d.modules).toEqual([...MODULE_IDS]);
    expect(d.items).toBe(t.sites.length + lic.length + guests.length + groups.length + settings.length + drives.length + teams.length);
    expect(d.coverage.sharepoint?.total).toBe(t.sites.length);
    expect(d.coverage.sharepoint?.errors).toBe(t.errors.length);
  });

  it("pages, and counts the whole match", () => {
    const first = run.rows(q({ limit: 5 }));
    const second = run.rows(q({ limit: 5, offset: 5 }));
    expect(first.total).toBe(t.sites.length);
    expect(first.rows).toHaveLength(5);
    expect(new Set([...first.rows, ...second.rows].map((r) => r.key)).size).toBe(10);
    expect(first.rows.every((r) => r.module === "sharepoint" && r.itemId === r.key)).toBe(true);
  });

  it("sorts by risk, module, numbers and text, with empty values last both ways", () => {
    const byRisk = run.rows(q({})).rows.map((r) => r.cells.risk as number);
    expect(byRisk).toEqual([...byRisk].sort((a, b) => b - a));
    for (const dir of ["asc", "desc"] as const) {
      const v = run.rows(q({ view: "sharepoint/links", sort: "expires", dir })).rows.map((r) => r.cells.expires);
      const firstEmpty = v.indexOf(null);
      if (firstEmpty >= 0) expect(v.slice(firstEmpty).every((x) => x === null)).toBe(true);
    }
    const titles = run.rows(q({ sort: "site", dir: "asc" })).rows.map((r) => String(r.cells.site).toLowerCase());
    expect(titles).toEqual([...titles].sort());
    expect(run.rows(q({ view: "findings", sort: "module" })).total).toBeGreaterThan(0);
  });

  it("groups a grouped view one row per site, with tags that add up to its rows", () => {
    const LINKS = "sharepoint/links";
    const page = run.groups(q({ view: LINKS }));
    const sitesWithLinks = new Set(t.links.map((l) => l.siteId));
    expect(page.total).toBe(sitesWithLinks.size);
    expect(page.rows).toBe(t.links.length);
    expect(new Set(page.groups.map((g) => g.itemId)).size).toBe(page.groups.length);
    for (const g of page.groups) {
      expect(g.rows).toBe(t.links.filter((l) => l.siteId === g.itemId).length);
      expect(g.tags.reduce((n, tag) => n + tag.count, 0)).toBe(g.rows);
      expect(g.title).toBe(t.sites.find((s) => s.id === g.itemId)!.title);
      // The expanded rows are the item's rows of the view, with the same filter.
      expect(run.rows(q({ view: LINKS, item: { module: "sharepoint", id: g.itemId } })).total).toBe(g.rows);
    }
    const ranks = page.groups.map((g) => ["high", "medium", "low"].indexOf(g.level ?? ""));
    expect(ranks).toEqual([...ranks].sort((a, b) => (a < 0 ? 9 : a) - (b < 0 ? 9 : b)));
    expect(page.groups.find((g) => g.tags.some((tag) => tag.value.includes(" · ")))).toBeDefined();
  });

  it("filters groups by the rows inside them, sorts them and pages them", () => {
    const high = run.groups(q({ view: "findings", levels: ["high"] }));
    expect(high.groups.every((g) => g.level === "high" && g.tags.every((tag) => tag.level === "high"))).toBe(true);
    const byRows = run.groups(q({ view: "findings", sort: "rows", dir: "desc" })).groups.map((g) => g.rows);
    expect(byRows).toEqual([...byRows].sort((a, b) => b - a));
    const byName = run.groups(q({ view: "findings", sort: "item", dir: "asc" })).groups.map((g) => g.title.toLowerCase());
    expect(byName).toEqual([...byName].sort());
    const a = run.groups(q({ view: "findings", limit: 3 }));
    const b = run.groups(q({ view: "findings", limit: 3, offset: 3 }));
    expect(new Set([...a.groups, ...b.groups].map((g) => g.key)).size).toBe(6);
    expect(() => run.groups(q({ view: SITES }))).toThrow(/not grouped/);
  });

  it("filters by text and level; wildcards in the text are plain characters", () => {
    expect(run.rows(q({ text: "Finance" })).rows.map((r) => r.cells.site)).toEqual(["Finance"]);
    expect(run.rows(q({ levels: ["high"] })).rows.every((r) => r.level === "high")).toBe(true);
    expect(run.rows(q({ text: "%" })).total).toBe(0);
    expect(likePattern("a_b%c\\")).toBe("%a\\_b\\%c\\\\%");
  });

  it("streams every matching row for an export, in the query order", () => {
    const all = [...run.eachRow({ view: "findings", text: "", levels: [], sort: "risk", dir: "desc" })];
    expect(all.map((r) => r.key)).toEqual(run.rows(q({ view: "findings", limit: 10_000 })).rows.map((r) => r.key));
  });

  it("returns an item with its findings, and null for an unknown item", () => {
    const d = run.itemDetail("sharepoint", t.sites[0]!.id)!;
    expect((d.bundle as SiteBundle).site.title).toBe(t.sites[0]!.title);
    expect(d.findings.every((f) => f.itemId === t.sites[0]!.id && f.module === "sharepoint")).toBe(true);
    expect(run.itemDetail("sharepoint", "nope")).toBeNull();
  });

  it("orders items waiting for the scan by report risk", () => {
    const big = demoRun(200);
    const pending = big.pending("sharepoint", 1000) as SiteBundle[];
    expect(pending.length).toBeGreaterThan(0);
    expect(pending.every((b) => b.site.readability === "pending")).toBe(true);
    const p = pending.map((b) => scanPriority(b.site));
    expect(p).toEqual([...p].sort((a, b) => b - a));
    big.close();
  });

  it("refuses to create a run twice and builds rows again for changed rules", () => {
    const store = new RunStore(tmp);
    const meta = {
      id: "2026-12-10T100000Z", demo: false, tenantId: "t", tenantDomain: "contoso.example", startedAt: "2026-12-10T10:00:00Z",
      finishedAt: null, state: "running" as const, scope: "all" as const, modules: ["sharepoint" as const], selected: {}, context: {},
    };
    const r = store.create(meta);
    r.putItems("sharepoint", [{ site: t.sites[0]!, links: [], broad: [], labels: [] }], null);
    store.closeAll();
    expect(() => RunDb.create(path.join(tmp, `${meta.id}.sqlite`), meta)).toThrow(/exists/);
    const again = new RunStore(tmp);
    expect(again.list().items.map((s) => s.id)).toEqual([meta.id]);
    expect(again.get(meta.id).rebuildIfStale()).toBe(false);
    again.closeAll();
  });

  it("adds the scan time to the sites view, marked when it is from an earlier run", () => {
    const store = new RunStore(tmp);
    const meta = {
      id: "2026-12-11T100000Z", demo: false, tenantId: "t", tenantDomain: "contoso.example", startedAt: "2026-12-11T10:00:00Z",
      finishedAt: null, state: "running" as const, scope: "all" as const, modules: ["sharepoint" as const], selected: {}, context: {},
    };
    const r = store.create(meta);
    const bundle = (i: number): SiteBundle => ({ site: t.sites[i]!, links: [], broad: [], labels: [] });
    r.putItems("sharepoint", [bundle(0)], "2026-12-11T10:05:00Z");
    r.putItems("sharepoint", [bundle(1)], "2026-12-01T09:00:00Z");
    r.putItems("sharepoint", [bundle(2)], null);
    const cells = (i: number) => r.rows(q({ item: { module: "sharepoint", id: t.sites[i]!.id } })).rows[0]!.cells;
    expect([0, 1, 2].map((i) => [cells(i).scanned, cells(i).scannedEarlier])).toEqual([
      ["2026-12-11T10:05:00Z", 0],
      ["2026-12-01T09:00:00Z", 1],
      [null, 0],
    ]);
    store.closeAll();
  });
});
