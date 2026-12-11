// The demo tenant as runs in memory: the same store and queries as a live run, with every module.
// Two runs a week apart, so the changes view has something to show: the earlier run is the later
// one with a few fixed edits (no random numbers: the demo generator's order stays as it is).
import { DEMO_START } from "../../shared/demoData";
import { MODULE_IDS } from "../../shared/model";
import { demoLicenses } from "../../shared/modules/licenses/demo";
import { DEMO_DOMAIN, demoTenant } from "../../shared/modules/sharepoint/demo";
import { bundlesOf, EDIT_LINK, type SharingLink, type SiteBundle } from "../../shared/modules/sharepoint/model";
import { RunDb } from "./runDb";

const WEEK_MS = 7 * 86_400_000;
/** How long a demo run took. */
const RUN_MS = 4 * 60_000;

function demoDb(id: string, tenantId: string, start: number, sites: SiteBundle[]): RunDb {
  const finishedAt = new Date(start + RUN_MS).toISOString();
  const run = RunDb.create(":memory:", {
    id, demo: true, tenantId, tenantDomain: DEMO_DOMAIN, startedAt: new Date(start).toISOString(),
    finishedAt, state: "done", scope: "all", modules: [...MODULE_IDS], selected: {}, context: {},
  });
  for (let i = 0; i < sites.length; i += 1000) run.putItems("sharepoint", sites.slice(i, i + 1000), finishedAt);
  run.putItems("licenses", demoLicenses(11, start), finishedAt);
  return run;
}

/** An Anyone link that can edit a file of the site: a high finding in the earlier run. */
const oldLink = (b: SiteBundle, name: string): SharingLink => ({
  id: `${b.site.id}-link-${name}`, siteId: b.site.id, itemId: `${b.site.id}-item-${name}`, itemPath: `/Shared Documents/Archive/${name}.xlsx`,
  isFolder: false, scope: "anonymous", type: EDIT_LINK, expires: null, hasPassword: false, recipients: 0,
});

/**
 * The earlier week: two sites had one link fewer (new now), one site had an Anyone link that is
 * gone now (closed), and a site that is not readable now was read then (its finding: not checked).
 */
export function earlierBundles(now: SiteBundle[]): SiteBundle[] {
  const out = structuredClone(now);
  const read = out.filter((b) => b.site.readability === "full");
  for (const b of read.filter((x) => x.links.length > 0).slice(0, 2)) b.links.pop();
  const closed = read[2];
  if (closed) closed.links.push(oldLink(closed, "budget-2025"));
  const unread = out.find((b) => b.site.readability === "none");
  if (unread) {
    unread.site = { ...unread.site, readability: "full", readError: null };
    unread.links.push(oldLink(unread, "salaries-2025"));
  }
  return out;
}

/** The demo runs, newest first. Sites in the demo; M365GOV_DEMO_SITES raises it to test a large tenant. */
export function demoRuns(sites = 20): RunDb[] {
  const t = demoTenant(7, DEMO_START, sites);
  const bundles = bundlesOf(t);
  const latest = demoDb(t.id, t.tenant.id, Date.parse(t.startedAt), bundles);
  latest.addErrors(t.errors);
  const earlier = demoDb("2026-11-24T090000Z", t.tenant.id, Date.parse(t.startedAt) - WEEK_MS, earlierBundles(bundles));
  return [latest, earlier];
}

/** The latest demo run alone. */
export function demoRun(sites = 20): RunDb {
  return demoRuns(sites)[0]!;
}
