import { describe, expect, it } from "vitest";
import { MAX_SELECTED_SITES } from "../../../shared/modules/sharepoint/model";
import { parseSiteList, siteRoot } from "./siteList";

describe("parseSiteList", () => {
  it("finds site addresses in any CSV column, once each, as the site root", () => {
    const csv = [
      "Name,Url,Owner",
      '"Finance","https://contoso.sharepoint.com/sites/Finance/Shared Documents/Forms/AllItems.aspx",ada@contoso.example',
      "HR;https://contoso.sharepoint.com/teams/hr",
      "dup,https://CONTOSO.sharepoint.com/sites/finance/",
    ].join("\n");
    expect(parseSiteList(csv)).toEqual({
      sites: ["https://contoso.sharepoint.com/sites/Finance", "https://contoso.sharepoint.com/teams/hr"],
      rejected: [],
      overLimit: 0,
    });
  });

  it("lists addresses that are not SharePoint sites", () => {
    const r = parseSiteList("http://contoso.sharepoint.com/sites/a https://evil.example/sites/b https://contoso.sharepoint.com");
    expect(r.sites).toEqual(["https://contoso.sharepoint.com"]);
    expect(r.rejected).toEqual(["http://contoso.sharepoint.com/sites/a", "https://evil.example/sites/b"]);
  });

  it("keeps the limit and counts what is left out", () => {
    const text = Array.from({ length: MAX_SELECTED_SITES + 3 }, (_, i) => `https://contoso.sharepoint.com/sites/s${i}`).join("\n");
    const r = parseSiteList(text);
    expect(r.sites).toHaveLength(MAX_SELECTED_SITES);
    expect(r.overLimit).toBe(3);
  });

  it("returns nothing for text without addresses", () => {
    expect(parseSiteList("no sites here")).toEqual({ sites: [], rejected: [], overLimit: 0 });
  });

  it("cuts an address to its site", () => {
    expect(siteRoot("https://contoso.sharepoint.com/sites/a/b/c.docx?x=1")).toBe("https://contoso.sharepoint.com/sites/a");
  });
});
