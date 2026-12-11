// SharePoint collector: the usage report lists every site (layer 1); the detailed scan reads
// links, broad access and label counts per site, highest report risk first (layer 2, D-007).
import type { SiteBundle } from "../../../shared/modules/sharepoint/model";
import { eachUntilStopped, errorMessage, RunStopped, type Collector, type ModuleEnv, type ModuleRun } from "../collector";
import { labelCatalog, namesConcealed, sharePointHost, urlKey, type LabelCatalog } from "./collectors/sites";
import { listSites } from "./listing";
import { readSitesPs } from "./psSites";
import { scanSite, type ScanOptions } from "./siteScan";

const GRAPH_SCOPES = [
  "https://graph.microsoft.com/Reports.Read.All",
  "https://graph.microsoft.com/ReportSettings.Read.All",
  "https://graph.microsoft.com/Sites.Read.All",
  "https://graph.microsoft.com/Files.Read.All",
  "https://graph.microsoft.com/GroupMember.Read.All",
  "https://graph.microsoft.com/InformationProtectionPolicy.Read",
] as const;

/**
 * A second source for the site list, for when the usage report fails (502 and 503 at Microsoft,
 * operator, 2026-12-11). getAllSites may need an application permission; search may list only the
 * sites the account can reach. The probe tells which answers with a delegated sign-in.
 */
const SITE_LIST_PROBES = [
  { name: "All sites (getAllSites)", url: "https://graph.microsoft.com/v1.0/sites/getAllSites?$select=id,webUrl&$top=200" },
  { name: "Site search (search=*)", url: "https://graph.microsoft.com/v1.0/sites?search=*&$select=id,webUrl&$top=200" },
] as const;

/** The labels for this run; a tenant without labels (or without the permission) gives none. */
const namesOf = (m: ModuleEnv) => labelCatalog(m.client).catch((): LabelCatalog => new Map());

async function prepare(env: ModuleEnv) {
  env.onProgress({ phase: "Checking report settings", done: 0, total: 0 });
  if (await namesConcealed(env.client)) {
    throw new RunStopped("The usage report hides site names. A Global Administrator can turn this off in the Microsoft 365 admin center: Settings > Org settings > Reports.");
  }
  const host = await sharePointHost(env.client);
  env.setSharePointHost(host);
  return { context: { host }, tenantDomain: host };
}

async function scan(m: ModuleRun): Promise<void> {
  const only = m.selected ? new Set(m.selected) : null;
  const pending = (m.run.pending("sharepoint", only ? Number.MAX_SAFE_INTEGER : m.limits.sitesPerRun) as SiteBundle[]).filter((b) => !only || only.has(urlKey(b.site.url)));
  const waiting = pending.map((b) => b.site);
  // The PowerShell facts were read in layer 1 (psSites.ts); the scan keeps them.
  const psOf = new Map(pending.filter((b) => b.ps).map((b) => [b.site.id, { ps: b.ps }]));
  const options: ScanOptions = { labelNames: await namesOf(m), maxLinkItems: m.limits.linkItemsPerSite, maxOtherFiles: m.limits.otherFilesPerSite };
  let done = 0;
  // A stopped run scans no further site; the sites left wait for the next collection.
  await eachUntilStopped(m.signal, waiting, m.limits.parallelSites, async (site) => {
    const r = await scanSite(m.client, site, options).catch((err: unknown) => ({
      bundle: { site: { ...site, readability: "none" as const, readError: errorMessage(err) }, links: [], broad: [], labels: [] }, errors: [],
    }));
    m.run.clearErrors("sharepoint", site.id);
    m.run.putItems("sharepoint", [{ ...r.bundle, ...psOf.get(site.id) }], m.now().toISOString());
    if (r.errors.length) m.run.addErrors(r.errors);
    m.onProgress({ phase: "Scanning sites", done: ++done, total: waiting.length });
  });
}

export const sharepointCollector: Collector = {
  id: "sharepoint",
  graphScopes: GRAPH_SCOPES,
  selectionKeys: (urls) => urls.map(urlKey),
  prepare,
  // The site list, then the PowerShell site settings of every listed site (D-026, operator "1b").
  list: async (m) => readSitesPs(m, await listSites(m, await namesOf(m))),
  scan,
  probes: SITE_LIST_PROBES,
};
