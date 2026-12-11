// SharePoint collector: the usage report lists every site (layer 1); the detailed scan reads
// links, broad access and label counts per site, highest report risk first (layer 2, D-007).
import type { SiteBundle } from "../../../shared/modules/sharepoint/model";
import { mapPool } from "../../graph/client";
import { errorMessage, RunStopped, type Collector, type ModuleEnv, type ModuleRun } from "../collector";
import { labelCatalog, namesConcealed, sharePointHost, urlKey, type LabelCatalog } from "./collectors/sites";
import { listSites } from "./listing";
import { scanSite, type ScanOptions } from "./siteScan";

const GRAPH_SCOPES = [
  "https://graph.microsoft.com/Reports.Read.All",
  "https://graph.microsoft.com/ReportSettings.Read.All",
  "https://graph.microsoft.com/Sites.Read.All",
  "https://graph.microsoft.com/Files.Read.All",
  "https://graph.microsoft.com/GroupMember.Read.All",
  "https://graph.microsoft.com/InformationProtectionPolicy.Read",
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
  const waiting = (m.run.pending("sharepoint", only ? Number.MAX_SAFE_INTEGER : m.limits.sitesPerRun) as SiteBundle[])
    .map((b) => b.site)
    .filter((s) => !only || only.has(urlKey(s.url)));
  const options: ScanOptions = { labelNames: await namesOf(m), maxLinkItems: m.limits.linkItemsPerSite, maxOtherFiles: m.limits.otherFilesPerSite };
  let done = 0;
  await mapPool(waiting, m.limits.parallelSites, async (site) => {
    const r = await scanSite(m.client, site, options).catch((err: unknown) => ({
      bundle: { site: { ...site, readability: "none" as const, readError: errorMessage(err) }, links: [], broad: [], labels: [] }, errors: [],
    }));
    m.run.clearErrors("sharepoint", site.id);
    m.run.putItems("sharepoint", [r.bundle], m.now().toISOString());
    if (r.errors.length) m.run.addErrors(r.errors);
    m.onProgress({ phase: "Scanning sites", done: ++done, total: waiting.length });
  });
}

export const sharepointCollector: Collector = {
  id: "sharepoint",
  graphScopes: GRAPH_SCOPES,
  selectionKeys: (urls) => urls.map(urlKey),
  prepare,
  list: async (m) => listSites(m, await namesOf(m)),
  scan,
};
