// The demo tenant as a run in memory: the same store and queries as a live run, with every module.
import { DEMO_START } from "../../shared/demoData";
import { MODULE_IDS } from "../../shared/model";
import { demoLicenses } from "../../shared/modules/licenses/demo";
import { DEMO_DOMAIN, demoTenant } from "../../shared/modules/sharepoint/demo";
import { bundlesOf } from "../../shared/modules/sharepoint/model";
import { RunDb } from "./runDb";

/** Sites in the demo; M365GOV_DEMO_SITES raises it to test a large tenant. */
export function demoRun(sites = 20): RunDb {
  const t = demoTenant(7, DEMO_START, sites);
  const run = RunDb.create(":memory:", {
    id: t.id, demo: true, tenantId: t.tenant.id, tenantDomain: DEMO_DOMAIN, startedAt: t.startedAt,
    finishedAt: t.finishedAt, state: "done", scope: "all", modules: [...MODULE_IDS], selected: {}, context: {},
  });
  const bundles = bundlesOf(t);
  for (let i = 0; i < bundles.length; i += 1000) run.putItems("sharepoint", bundles.slice(i, i + 1000), t.finishedAt);
  run.putItems("licenses", demoLicenses(11, Date.parse(t.startedAt)), t.finishedAt);
  run.addErrors(t.errors);
  return run;
}
