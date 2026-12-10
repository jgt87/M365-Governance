import { describe, expect, it } from "vitest";
import { fakeFetch } from "../../../../tests/helpers/fakeFetch";
import { ReadOnlyClient } from "../../../graph/client";
import { classifyLogin, collectBroad, realRoles } from "./broad";
import { labelQueryUrl, labelsFromSearch } from "./labels";
import { expiry, linkFromPermission, parseSharingGroup } from "./links";
import { spPath, spString } from "./sharepoint";
import { siteFromReport, titleFromUrl, urlKey } from "./sites";

const SITE = "https://demo.sharepoint.com/sites/project-atlas";
const ITEM = "0f1e2d3c-4b5a-4968-8776-655443322110";
const LINK = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

describe("sites", () => {
  it("maps a report row with label, group and link counts", () => {
    const groups = new Map([[urlKey(SITE + "/"), { id: "g1", isTeam: true, labelId: null }]]);
    const site = siteFromReport(
      { siteId: "s1", siteUrl: SITE, ownerDisplayName: "Ada Verhoef", ownerPrincipalName: "ada@demo-tenant.example", siteSensitivityLabelId: "l1", anonymousLinkCount: 2, companyLinkCount: 1.4 },
      new Map([["l1", "Confidential"]]),
      groups,
    );
    expect(site).toMatchObject({ id: "s1", title: "project atlas", groupId: "g1", isTeam: true, label: { name: "Confidential" }, readability: "pending" });
    expect(site?.reportLinks).toEqual({ anonymous: 2, organization: 1, guest: 0, member: 0 });
  });

  it("skips deleted sites and rows without a URL", () => {
    expect(siteFromReport({ siteUrl: SITE, isDeleted: true }, new Map(), new Map())).toBeNull();
    expect(siteFromReport({ siteId: "x" }, new Map(), new Map())).toBeNull();
  });

  it("makes a title from the URL", () => {
    expect(titleFromUrl("https://x.sharepoint.com/sites/HR_Policies/")).toBe("hr policies");
  });
});

describe("sharepoint url helpers", () => {
  it("quotes string values once", () => {
    expect(decodeURIComponent(spString("O'Brien"))).toBe("'O''Brien'");
  });

  it("accepts only https SharePoint site URLs", () => {
    expect(spPath(SITE + "/", "/_api/web")).toBe(SITE + "/_api/web");
    expect(() => spPath("http://demo.sharepoint.com/sites/a", "/x")).toThrow();
    expect(() => spPath("https://evil.example/sites/a", "/x")).toThrow();
  });
});

describe("links", () => {
  it("parses sharing group titles", () => {
    expect(parseSharingGroup(`SharingLinks.${ITEM}.OrganizationEdit.${LINK}`)).toEqual({ itemGuid: ITEM, hint: "OrganizationEdit" });
    expect(parseSharingGroup("Project Atlas Members")).toBeNull();
    expect(parseSharingGroup(`SharingLinks.${ITEM}.Flexible`)).toBeNull();
  });

  it("maps permissions to links and drops plain grants", () => {
    const base = { siteId: "s1", itemId: ITEM, itemPath: "/sites/a/Docs/x.docx", isFolder: false };
    expect(linkFromPermission({ id: "p1", link: { scope: "anonymous", type: "edit" }, expirationDateTime: "0001-01-01T00:00:00Z" }, base)).toMatchObject({ scope: "anonymous", type: "edit", expires: null });
    expect(linkFromPermission({ id: "p2", link: { scope: "users", type: "view" }, grantedToIdentitiesV2: [{}, {}] }, base)).toMatchObject({ recipients: 2 });
    expect(linkFromPermission({ id: "p3" }, base)).toBeNull();
    expect(linkFromPermission({ id: "p4", link: { scope: "existingAccess" } }, base)).toBeNull();
    expect(expiry("2027-01-01T00:00:00Z")).toBe("2027-01-01T00:00:00Z");
  });
});

describe("broad", () => {
  it("classifies claims", () => {
    expect(classifyLogin("c:0-.f|rolemanager|spo-grid-all-users/11111111-2222-4333-8444-555555555555").kind).toBe("everyoneExceptExternal");
    expect(classifyLogin("c:0(.s|true").kind).toBe("everyone");
    expect(classifyLogin("c:0t.c|tenant|11111111-2222-4333-8444-555555555555")).toEqual({ kind: "entraGroup", groupId: "11111111-2222-4333-8444-555555555555" });
    expect(classifyLogin("i:0#.f|membership|ada@demo-tenant.example").kind).toBe("other");
  });

  it("ignores Limited Access", () => {
    expect(realRoles([{ Name: "Limited Access" }, { Name: "Read" }])).toEqual(["Read"]);
  });

  it("finds Everyone inside a SharePoint group and counts an Entra group", async () => {
    const ra = `${SITE}/_api/web/roleassignments?$expand=Member,RoleDefinitionBindings&$select=Member/Id,Member/Title,Member/LoginName,Member/PrincipalType,RoleDefinitionBindings/Name`;
    const gid = "11111111-2222-4333-8444-555555555555";
    const f = fakeFetch({
      [ra]: [{ status: 200, body: { value: [
        { Member: { Id: 5, Title: "Visitors", LoginName: "Visitors", PrincipalType: 8 }, RoleDefinitionBindings: [{ Name: "Read" }] },
        { Member: { Id: 9, Title: "All staff", LoginName: `c:0t.c|tenant|${gid}`, PrincipalType: 4 }, RoleDefinitionBindings: [{ Name: "Edit" }] },
        { Member: { Id: 7, Title: "SharingLinks.x", LoginName: "SharingLinks.x", PrincipalType: 8 }, RoleDefinitionBindings: [{ Name: "Limited Access" }] },
      ] } }],
      [`${SITE}/_api/web/sitegroups/GetById(5)/users?$select=Id,Title,LoginName,PrincipalType`]: [{ status: 200, body: { value: [
        { Id: 1, Title: "Everyone except external users", LoginName: `c:0-.f|rolemanager|spo-grid-all-users/${gid}`, PrincipalType: 4 },
      ] } }],
      [`https://graph.microsoft.com/v1.0/groups/${gid}/members/$count`]: [{ status: 200, body: 812 }],
    });
    const c = new ReadOnlyClient({ fetch: f.fetch, token: async () => "t" });
    const grants = await collectBroad(c, { id: "s1", url: SITE });
    expect(grants).toEqual([
      { siteId: "s1", principal: "everyoneExceptExternal", principalName: "Everyone except external users (in Visitors)", memberCount: null, role: "Read", path: "/" },
      { siteId: "s1", principal: "largeGroup", principalName: "All staff", memberCount: 812, role: "Edit", path: "/" },
    ]);
    expect(f.calls.every((x) => x.method === "GET")).toBe(true);
  });
});

describe("labels", () => {
  it("counts labelled files from the refiner", () => {
    const body = { PrimaryQueryResult: { RelevantResults: { TotalRows: 100 }, RefinementResults: { Refiners: [{ Name: "InformationProtectionLabelId", Entries: [
      { RefinementName: "l1", RefinementCount: "30" }, { RefinementName: "l2", RefinementCount: 10 }, { RefinementName: "", RefinementCount: 60 },
    ] }] } } };
    expect(labelsFromSearch(body, "s1", new Map([["l1", "Internal"]]))).toMatchObject({ files: 100, labelled: 40, byLabel: { Internal: 30, "Unknown label": 10 }, complete: true });
    expect(labelsFromSearch({}, "s1", new Map())).toMatchObject({ files: 0, labelled: 0, complete: false });
  });

  it("builds a query limited to the site", () => {
    const q = decodeURIComponent(labelQueryUrl(SITE));
    expect(q).toContain(`querytext='path:"${SITE}" IsDocument:true'`);
    expect(q.startsWith(`${SITE}/_api/search/query?`)).toBe(true);
  });
});
