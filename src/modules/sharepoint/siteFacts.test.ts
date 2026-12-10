import { describe, expect, it } from "vitest";
import { demoTenant } from "../../../shared/modules/sharepoint/demo";
import { safeHref, siteFacts } from "./siteFacts";
import { NO_VALUE } from "../../lib/wording";

describe("siteFacts", () => {
  it("describes owners, Teams link and readability", () => {
    const site = { ...demoTenant().sites[0]!, owners: [], isTeam: false, groupId: "g", readability: "none" as const, readError: "No access." };
    const facts = Object.fromEntries(siteFacts(site));
    expect(facts.Owners).toBe(NO_VALUE);
    expect(facts.Teams).toBe("Group site, no team");
    expect(facts["Read by this tool"]).toBe("Not readable. No access.");
  });

  it("links only https addresses", () => {
    expect(safeHref("https://demo.sharepoint.example/sites/a")).toBe("https://demo.sharepoint.example/sites/a");
    for (const bad of ["javascript:alert(1)", "http://x.example", "not a url", "data:text/html,<script>"]) expect(safeHref(bad)).toBeNull();
  });
});
