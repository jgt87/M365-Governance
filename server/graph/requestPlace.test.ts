import { describe, expect, it } from "vitest";
import { requestPlace } from "./requestPlace";

describe("requestPlace", () => {
  it("takes the IDs out of a Graph address and drops the query", () => {
    expect(requestPlace("https://graph.microsoft.com/v1.0/sites/contoso.sharepoint.example,1b2c3d4e-0000-4000-8000-000000000001,1b2c3d4e-0000-4000-8000-000000000002/drives?$top=200&$skiptoken=abc", false))
      .toBe("graph.microsoft.com/v1.0/sites/{id}/drives");
    expect(requestPlace("https://graph.microsoft.com/v1.0/users/1b2c3d4e-0000-4000-8000-000000000003/licenseDetails", false)).toBe("graph.microsoft.com/v1.0/users/{id}/licenseDetails");
    expect(requestPlace("https://graph.microsoft.com/v1.0/users/ada@contoso.example", false)).toBe("graph.microsoft.com/v1.0/users/{id}");
    expect(requestPlace("https://graph.microsoft.com/v1.0/drives/b!AbCdEf123/items/01ABCDEFGHIJKLMNOPQRSTUV/permissions", false)).toBe("graph.microsoft.com/v1.0/drives/{id}/items/{id}/permissions");
  });

  it("keeps function names and fixed parts", () => {
    expect(requestPlace("https://graph.microsoft.com/v1.0/reports/getSharePointSiteUsageDetail(period='D7')?$format=application/json", false))
      .toBe("graph.microsoft.com/v1.0/reports/getSharePointSiteUsageDetail(period='D7')");
    expect(requestPlace("https://graph.microsoft.com/v1.0/sites/getAllSites", false)).toBe("graph.microsoft.com/v1.0/sites/getAllSites");
  });

  it("takes the site name out of a SharePoint address", () => {
    expect(requestPlace("https://contoso.sharepoint.example/sites/Finance/_api/web/roleassignments?$expand=Member", false)).toBe("contoso.sharepoint.example/sites/{id}/_api/web/roleassignments");
    expect(requestPlace("https://contoso.sharepoint.example/teams/Sales/_api/web", false)).toBe("contoso.sharepoint.example/teams/{id}/_api/web");
  });

  it("shows a download address as its host only", () => {
    expect(requestPlace("https://reports.office.example/data/download/JKLMNOP123456?sig=secret", true)).toBe("reports.office.example (report download address)");
  });
});
