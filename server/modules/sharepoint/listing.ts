// SharePoint layer 1 (D-007): every site from the usage report, with an earlier run's results
// kept for sites with no activity since that scan.
import type { Site, SiteBundle } from "../../../shared/modules/sharepoint/model";
import type { Stored } from "../../store/runDb";
import type { ModuleRun } from "../collector";
import { reportRows, siteFromReport, titleFromUrl, urlKey, type LabelCatalog } from "./collectors/sites";

const CHUNK = 1000;

/** True when the site had activity on or after the day of the earlier scan. */
export function activeSince(lastActivity: string | null, scannedAt: string | null): boolean {
  if (!scannedAt) return true;
  return lastActivity !== null && lastActivity.slice(0, 10) >= scannedAt.slice(0, 10);
}

/**
 * The site from the report with an earlier scan's results. They are kept as they are when the site
 * had no activity since; with activity (or when the operator named it) the site waits for a new
 * scan ("pending") and keeps its earlier findings with their scan date until that scan replaces
 * them: an emptied site read as "nothing found" (operator, 2026-12-11: "always append + update").
 */
const psOf = (prev: Stored<SiteBundle> | null): Pick<SiteBundle, "ps"> => (prev?.bundle.ps ? { ps: prev.bundle.ps } : {});

export function carryOver(site: Site, prev: Stored<SiteBundle> | null, due = false): Stored<SiteBundle> {
  // The PowerShell facts are the site's own, with their own read date (psSites.ts): they stay.
  if (!prev || prev.bundle.site.readability === "pending" && prev.scannedAt === null) return { bundle: { site, links: [], broad: [], labels: [], ...psOf(prev) }, scannedAt: null };
  const old = prev.bundle.site;
  const rescan = due || activeSince(site.lastActivity, prev.scannedAt);
  const kept: Site = { ...site, title: old.title, owners: old.owners, groupId: old.groupId, isTeam: old.isTeam, label: site.label ?? old.label, readability: rescan ? "pending" : old.readability, readError: rescan ? null : old.readError };
  return { bundle: { ...prev.bundle, site: kept }, scannedAt: prev.scannedAt };
}

/** A site the operator asked for that the report does not list (new, or not yet counted). */
export function siteFromUrl(url: string): Site {
  return {
    id: urlKey(url), url, title: titleFromUrl(url), template: null, owners: [], lastActivity: null, storageBytes: null, fileCount: null,
    label: null, groupId: null, isTeam: false, readability: "pending", readError: null, reportLinks: null, externalSharing: null,
  };
}

const previousOf = (m: ModuleRun, id: string) => (m.previous?.item("sharepoint", id) ?? null) as Stored<SiteBundle> | null;

/** Lists every site into the run; returns the sites listed (and named), for the PowerShell step. */
export async function listSites(m: ModuleRun, names: LabelCatalog): Promise<Site[]> {
  m.onProgress({ phase: "Reading the site list", done: 0, total: 0 });
  const selected = new Set(m.selected ?? []);
  const sites = (await reportRows(m.client)).map((r) => siteFromReport(r, names, new Map())).filter((s): s is Site => s !== null);
  const listed = new Set(sites.map((s) => urlKey(s.url)));
  for (const key of selected) if (!listed.has(key)) sites.push(siteFromUrl(key));
  // A stopped run stores no further part; the sites not stored keep the earlier run's copy.
  for (let i = 0; i < sites.length && !m.signal.aborted; i += CHUNK) {
    const part = sites.slice(i, i + CHUNK).map((s) => carryOver(s, previousOf(m, s.id), selected.has(urlKey(s.url))));
    const byScan = new Map<string | null, SiteBundle[]>();
    for (const p of part) byScan.set(p.scannedAt, [...(byScan.get(p.scannedAt) ?? []), p.bundle]);
    for (const [at, bundles] of byScan) m.run.putItems("sharepoint", bundles, at);
    m.onProgress({ phase: "Reading the site list", done: Math.min(i + CHUNK, sites.length), total: sites.length });
  }
  return sites;
}
