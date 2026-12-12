// The demo tenant as runs in memory: the same store and queries as a live run, with every module.
// Two runs a week apart, so the changes view has something to show: the earlier run is the later
// one with a few fixed edits (no random numbers: the demo generator's order stays as it is).
import { DEMO_START } from "../../shared/demoData";
import { MODULE_IDS } from "../../shared/model";
import { demoGroups } from "../../shared/modules/groups/demo";
import { demoGuests } from "../../shared/modules/guests/demo";
import { demoOneDrives } from "../../shared/modules/onedrive/demo";
import { demoTeamsPolicies } from "../../shared/modules/teams/demo";
import { demoTenantSettings } from "../../shared/modules/tenant/demo";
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
  run.putItems("guests", demoGuests(23, start), finishedAt);
  run.putItems("groups", demoGroups(31, start), finishedAt);
  run.putItems("onedrive", demoOneDrives(41, start), finishedAt);
  run.putItems("teams", demoTeamsPolicies(41), finishedAt);
  run.putItems("tenant", demoTenantSettings(31), finishedAt);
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

/** Invented failed requests, so the banner line and its list show: one refused, one retried, one download. */
function addDemoRequests(run: RunDb, lastAt: string): void {
  const sp = "demo-tenant.sharepoint.example/sites/{id}/_api/web/roleassignments";
  const add = (status: number | null, place: string, outcome: "failed" | "retried", tries: number, message: string, times: number) => {
    for (let i = 0; i < times; i++) run.addRequest({ status, place, outcome, tries, lastAt, message });
  };
  add(403, sp, "failed", 1, "403: Access denied. You do not have permission to perform this action or access this resource.", 2);
  add(503, "graph.microsoft.com/v1.0/reports/getSharePointSiteUsageDetail(period='D7')", "retried", 2, "503: The continuation cannot be processed currently. Retry this request.", 1);
  add(502, "reports.office.example (report download address)", "retried", 1, "502", 1);
}

/** The demo runs, newest first. Sites in the demo; M365GOV_DEMO_SITES raises it to test a large tenant. */
export function demoRuns(sites = 20): RunDb[] {
  const t = demoTenant(7, DEMO_START, sites);
  const bundles = bundlesOf(t);
  const latest = demoDb(t.id, t.tenant.id, Date.parse(t.startedAt), bundles);
  latest.addErrors(t.errors);
  addDemoRequests(latest, new Date(Date.parse(t.startedAt) + RUN_MS).toISOString());
  const earlier = demoDb("2026-11-24T090000Z", t.tenant.id, Date.parse(t.startedAt) - WEEK_MS, earlierBundles(bundles));
  return [latest, earlier];
}

/** The latest demo run alone. */
export function demoRun(sites = 20): RunDb {
  return demoRuns(sites)[0]!;
}
