// The site policies only PowerShell gives (D-026): Get-SPOSite -Identity <url> for every listed site,
// as its own step after the site list (operator "1b", 2026-12-11). Only -Identity fills the policy
// properties; a list call (-Limit All, -Filter) leaves them empty (Microsoft Learn, Get-SPOSite).
// One call per site, up to parallelSites at once (the session may still run them one by one).
// A failed call makes that site "Not readable" with the reason, never a finding; without a session
// every site is "not connected". Values read before stay with their own read date when this run
// cannot read them (D-025). Lock state comes from LockState here too: one source for the site's policies.
import { z } from "zod";
import type { CollectError } from "../../../shared/model";
import { SITE_PS_NOT_CONNECTED, type Site, type SiteBundle, type SitePs } from "../../../shared/modules/sharepoint/model";
import { PsError, type PsReader } from "../../powershell/types";
import { eachUntilStopped, errorMessage, type ModuleRun } from "../collector";
import { LOCK_STATES, type SharingLevel } from "../../../shared/modules/tenant/psNames";
import { canReadTenant, enumName, psValue, readSpoTenant, sharingName, single, unmanagedName } from "../tenant/psTenant";

/** The progress phase, and the step a failed site's run note names. */
const PHASE = "PowerShell site settings";
const STEP = PHASE;

const rawSiteSchema = z.object({
  SharingCapability: psValue,
  ConditionalAccessPolicy: psValue,
  LockState: psValue,
  RestrictedAccessControl: z.boolean().nullish().catch(null),
});

/** Get-SPOSite's answer as the site's facts. LockState is a string property: taken by name only. */
export function toSitePs(body: unknown, tenantSharing: SharingLevel | null, readAt: string): SitePs {
  const raw = rawSiteSchema.parse(single(body));
  return {
    state: "read", readAt, note: null, sharing: sharingName(raw.SharingCapability), tenantSharing,
    unmanagedDevices: unmanagedName(raw.ConditionalAccessPolicy), lockState: enumName(LOCK_STATES, raw.LockState, 0), restricted: raw.RestrictedAccessControl ?? null,
  };
}

/** This run's facts against the stored ones: values read before stay, with their date, when this run read none. */
export function mergePs(next: SitePs, prev: SitePs | undefined): SitePs {
  return next.state !== "read" && prev?.state === "read" ? prev : next;
}

/** The tenant's SharePoint sharing level, to compare each site with; null when it cannot be read. */
async function tenantSharing(ps: PsReader): Promise<SharingLevel | null> {
  if (!canReadTenant(ps)) return null;
  return readSpoTenant(ps).then((t) => sharingName(t.SharingCapability), () => null);
}

export interface SiteRead {
  ps: SitePs;
  error: CollectError | null;
}

/** One site: read, not connected (no note: a status), or not readable with the reason. */
export async function readSitePs(ps: PsReader, site: Site, tenant: SharingLevel | null, readAt: string): Promise<SiteRead> {
  if (!ps.canRead("Get-SPOSite")) return { ps: SITE_PS_NOT_CONNECTED, error: null };
  try {
    return { ps: toSitePs(await ps.get("Get-SPOSite", { Identity: site.url }), tenant, readAt), error: null };
  } catch (err) {
    if (err instanceof PsError && err.kind === "notConnected") return { ps: SITE_PS_NOT_CONNECTED, error: null };
    const note = errorMessage(err).slice(0, 500);
    return { ps: { ...SITE_PS_NOT_CONNECTED, state: "notReadable", note }, error: { module: "sharepoint", itemId: site.id, step: STEP, message: `Not readable with PowerShell: ${note}` } };
  }
}

/** Stores the site's facts on its bundle as this run holds it, keeping its scan date. */
function store(m: ModuleRun, site: Site, read: SiteRead): void {
  const stored = m.run.item("sharepoint", site.id);
  if (!stored) return;
  const b = stored.bundle as SiteBundle;
  m.run.putItems("sharepoint", [{ ...b, ps: mergePs(read.ps, b.ps) }], stored.scannedAt);
  if (read.error) m.run.addErrors([read.error]);
}

/** The step: every listed site, with progress. Without a session nothing is called and each site says so. */
export async function readSitesPs(m: ModuleRun, sites: Site[]): Promise<void> {
  const tenant = await tenantSharing(m.ps);
  const readAt = m.now().toISOString();
  let done = 0;
  m.onProgress({ phase: PHASE, done, total: sites.length });
  // A stopped run calls Get-SPOSite for no further site; the calls running finish and are stored.
  await eachUntilStopped(m.signal, sites, m.limits.parallelSites, async (site) => {
    store(m, site, await readSitePs(m.ps, site, tenant, readAt));
    m.onProgress({ phase: PHASE, done: ++done, total: sites.length });
  });
}
