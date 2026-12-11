// A view's summary covers every row of the view in the run, not one page.
import { describe, expect, it } from "vitest";
import { tenantExposure, type TenantExposure } from "../shared/modules/sharepoint/exposure";
import { FINDINGS_VIEW, viewId } from "../shared/registry";
import { RISK_KEY } from "../shared/viewDefs";
import { demoRuns } from "./store/demoRun";
import { viewSummary } from "./viewSummary";

describe("view summary", () => {
  const [run] = demoRuns();
  const sites = viewId("sharepoint", "sites");

  it("gives the Sites view the tenant exposure over all its sites", () => {
    const cells = [...run!.eachRow({ view: sites, text: "", levels: [], sort: RISK_KEY, dir: "desc" })].map((r) => r.cells);
    const s = viewSummary(run!, sites) as TenantExposure;
    expect(s).toEqual(tenantExposure(cells));
    expect(s.scored + s.unscored).toBe(cells.length);
    // More sites than one page of the dashboard would hold is not needed: it reads the view, not a page.
    expect(cells.length).toBeGreaterThan(10);
    expect(s.scored).toBeGreaterThan(0);
  });

  it("gives nothing for a view without a summary or an unknown view", () => {
    expect(viewSummary(run!, FINDINGS_VIEW)).toBeUndefined();
    expect(viewSummary(run!, viewId("sharepoint", "links"))).toBeUndefined();
    expect(viewSummary(run!, "sharepoint/../x")).toBeUndefined();
  });
});
