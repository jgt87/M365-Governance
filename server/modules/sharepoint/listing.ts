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

/** The site from the report with an earlier scan's results, when they still hold. */
export function carryOver(site: Site, prev: Stored<SiteBundle> | null): Stored<SiteBundle> {
  const fresh = { bundle: { site, links: [], broad: [], labels: [] }, scannedAt: null };
  if (!prev || prev.bundle.site.readability === "pending" || activeSince(site.lastActivity, prev.scannedAt)) return fresh;
  const old = prev.bundle.site;
  const kept: Site = { ...site, title: old.title, owners: old.owners, groupId: old.groupId, isTeam: old.isTeam, label: site.label ?? old.label, readability: old.readability, readError: old.readError };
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

export async function listSites(m: ModuleRun, names: LabelCatalog): Promise<void> {
  m.onProgress({ phase: "Reading the site list", done: 0, total: 0 });
  const selected = new Set(m.selected ?? []);
  const sites = (await reportRows(m.client)).map((r) => siteFromReport(r, names, new Map())).filter((s): s is Site => s !== null);
  const listed = new Set(sites.map((s) => urlKey(s.url)));
  for (const key of selected) if (!listed.has(key)) sites.push(siteFromUrl(key));
  for (let i = 0; i < sites.length; i += CHUNK) {
    const part = sites.slice(i, i + CHUNK).map((s) => carryOver(s, selected.has(urlKey(s.url)) ? null : previousOf(m, s.id)));
    const byScan = new Map<string | null, SiteBundle[]>();
    for (const p of part) byScan.set(p.scannedAt, [...(byScan.get(p.scannedAt) ?? []), p.bundle]);
    for (const [at, bundles] of byScan) m.run.putItems("sharepoint", bundles, at);
    m.onProgress({ phase: "Reading the site list", done: Math.min(i + CHUNK, sites.length), total: sites.length });
  }
}
