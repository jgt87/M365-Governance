import { describe, expect, it } from "vitest";
import { fakeFetch } from "../../../../tests/helpers/fakeFetch";
import { ReadOnlyClient } from "../../../graph/client";
import { classifyLogin, collectBroad, realRoles } from "./broad";
import { collectLabels, labelQueryUrl, labelsFromSearch, topLabel } from "./labels";
import { documentQueryUrl, otherFileOf, otherFilesOf, otherListUrl, otherTypesOf } from "./otherFiles";
import { expiry, linkFromPermission, parseSharingGroup } from "./links";
import { spPath, spString } from "./sharepoint";
import { csvRecords } from "../../../graph/csv";
import { reportRows, rowFromCsv, siteFromReport, titleFromUrl, urlKey } from "./sites";

const SITE = "https://demo.sharepoint.com/sites/project-atlas";
const ITEM = "0f1e2d3c-4b5a-4968-8776-655443322110";
const LINK = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

describe("sites", () => {
  it("maps a report row with label, group and link counts", () => {
    const groups = new Map([[urlKey(SITE + "/"), { id: "g1", isTeam: true, labelId: null }]]);
    const site = siteFromReport(
      { siteId: "s1", siteUrl: SITE, ownerDisplayName: "Ada Verhoef", ownerPrincipalName: "ada@demo-tenant.example", siteSensitivityLabelId: "l1", anonymousLinkCount: 2, companyLinkCount: 1.4 },
      new Map([["l1", { name: "Confidential", sensitivity: 30 }]]),
      groups,
    );
    expect(site).toMatchObject({ id: "s1", title: "project atlas", groupId: "g1", isTeam: true, label: { name: "Confidential", sensitivity: 30 }, readability: "pending" });
    expect(site?.reportLinks).toEqual({ anonymous: 2, organization: 1, guest: 0, member: 0 });
  });

  it("skips deleted sites and rows without a URL", () => {
    expect(siteFromReport({ siteUrl: SITE, isDeleted: true }, new Map(), new Map())).toBeNull();
    expect(siteFromReport({ siteId: "x" }, new Map(), new Map())).toBeNull();
  });

  it("makes a title from the URL", () => {
    expect(titleFromUrl("https://x.sharepoint.com/sites/HR_Policies/")).toBe("hr policies");
  });

  const CSV_HEAD = "Report Refresh Date,Site Id,Site URL,Owner Display Name,Is Deleted,Last Activity Date,Site Sensitivity Label Id,External Sharing,Unmanaged Device Policy,Geo Location,File Count,Active File Count,Page View Count,Visited Page Count,Anonymous Link Count,Company Link Count,Secure Link For Guest Count,Secure Link For Member Count,Storage Used (Byte),Storage Allocated (Byte),Root Web Template,Owner Principal Name,Report Period";
  const CSV_ROW = `2026-12-10,s1,${SITE},Ada Verhoef,False,2026-12-01,l1,ExternalUserSharingOnly,,EUR,12,3,40,9,2,1,0,4,2048,1099511627776,Group,ada@demo-tenant.example,30`;
  const REPORT = "https://graph.microsoft.com/beta/reports/getSharePointSiteUsageDetail(period='D30')";

  it("maps a CSV row of the usage report like a JSON row; empty cells are null", () => {
    const [rec] = csvRecords(`${CSV_HEAD}\n${CSV_ROW}`);
    expect(rowFromCsv(rec)).toEqual({
      siteId: "s1", siteUrl: SITE, ownerDisplayName: "Ada Verhoef", ownerPrincipalName: "ada@demo-tenant.example", isDeleted: false,
      lastActivityDate: "2026-12-01", siteSensitivityLabelId: "l1", externalSharing: "ExternalUserSharingOnly", fileCount: 12,
      anonymousLinkCount: 2, companyLinkCount: 1, secureLinkForGuestCount: 0, secureLinkForMemberCount: 4, storageUsedInBytes: 2048, rootWebTemplate: "Group",
    });
    expect(rowFromCsv({ "Site URL": SITE, "Is Deleted": "True", "File Count": "" })).toMatchObject({ isDeleted: true, fileCount: null, siteId: null });
  });

  it("reads the usage report as one file, and page by page when the file fails", async () => {
    const lines: string[] = [];
    const file = fakeFetch({
      [`${REPORT}?$format=text/csv`]: [{ status: 302, headers: { location: "https://dl.example/d/1" } }],
      "https://dl.example/d/1": [{ status: 200, text: `${CSV_HEAD}\n${CSV_ROW}\n` }],
    });
    const c1 = new ReadOnlyClient({ fetch: file.fetch, token: async () => "t", sleep: async () => {}, log: (l) => lines.push(l) });
    expect((await reportRows(c1)).map((r) => r.siteUrl)).toEqual([SITE]);
    const paged = fakeFetch({
      [`${REPORT}?$format=text/csv`]: [{ status: 403, body: { error: { message: "No" } } }],
      [`${REPORT}?$format=application/json`]: [{ status: 200, body: { value: [{ siteUrl: SITE }] } }],
    });
    const c2 = new ReadOnlyClient({ fetch: paged.fetch, token: async () => "t", sleep: async () => {}, log: (l) => lines.push(l) });
    expect((await reportRows(c2)).map((r) => r.siteUrl)).toEqual([SITE]);
    expect(lines.at(-1)).toMatch(/as one file failed \(403: No\); reading it page by page/);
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
    expect(labelsFromSearch(body, "s1", new Map([["l1", { name: "Internal", sensitivity: 10 }]]))).toMatchObject({ files: 100, labelled: 40, byLabel: { Internal: 30, "Unknown label": 10 }, complete: true, top: { name: "Internal", sensitivity: 10 } });
    expect(labelsFromSearch({}, "s1", new Map())).toMatchObject({ files: 0, labelled: 0, complete: false, top: null });
  });

  it("finds the most sensitive label on at least one file, by sensitivity value", () => {
    const labels = new Map([["l1", { name: "Internal", sensitivity: 10 }], ["l2", { name: "Highly confidential", sensitivity: 40 }], ["l3", { name: "Secret", sensitivity: 90 }], ["l4", { name: "No value", sensitivity: null }]]);
    const e = (id: string, n: number) => ({ RefinementName: id, RefinementCount: n });
    // Ids match in any case; a label with no file and one with no value do not count.
    expect(topLabel([e("L1", 5), e("l2", 1), e("l3", 0), e("l4", 9), e("", 50)], labels)).toEqual({ name: "Highly confidential", sensitivity: 40 });
    expect(topLabel([e("l4", 9)], labels)).toBeNull();
  });

  it("builds queries limited to the site: label counts over labelable types, and all documents", () => {
    const q = decodeURIComponent(labelQueryUrl(SITE));
    expect(q).toContain(`querytext='path:"${SITE}" IsDocument:true (FileExtension:doc OR FileExtension:docx OR `);
    expect(q).toContain("FileExtension:xlsb OR ");
    expect(q).toContain(" OR FileExtension:pdf)'");
    expect(q).not.toContain("FileExtension:mp4");
    expect(q).toContain("refiners='InformationProtectionLabelId'");
    expect(q.startsWith(`${SITE}/_api/search/query?`)).toBe(true);
    const all = decodeURIComponent(documentQueryUrl(SITE));
    expect(all).toContain(`querytext='path:"${SITE}" IsDocument:true'`);
    expect(all).toContain("refiners='FileExtension(filter=600/0/*)'");
    const list = decodeURIComponent(otherListUrl(SITE, 500, 200));
    expect(list).toContain(`querytext='path:"${SITE}" IsDocument:true -FileExtension:doc -FileExtension:docx `);
    expect(list).toContain(" -FileExtension:pdf'");
    expect(list).toContain("sortlist='LastModifiedTime:descending'");
    expect(list).toContain("startrow=500&rowlimit=200");
    expect(list).not.toContain("rowlimit=0");
  });
});

describe("files that cannot take a label", () => {
  const body = (total: number, extra: object = {}) => ({ PrimaryQueryResult: { RelevantResults: { TotalRows: total, ...extra }, RefinementResults: { Refiners: [
    { Name: "InformationProtectionLabelId", Entries: [] },
    { Name: "FileExtension", Entries: [{ RefinementName: "docx", RefinementCount: 90 }, { RefinementName: "TXT", RefinementCount: "25" }, { RefinementName: "zip", RefinementCount: 5 }, { RefinementName: "png", RefinementCount: 0 }] },
  ] } } });
  const row = (name: string, type: string, at: string) => ({ Cells: [
    { Key: "Filename", Value: name }, { Key: "Path", Value: `${SITE}/Shared Documents/${name}` }, { Key: "FileExtension", Value: type }, { Key: "LastModifiedTime", Value: at },
  ] });

  it("counts per extension, leaving out the types that take a label", () => {
    expect(otherFilesOf(120, 100)).toBe(20);
    expect(otherFilesOf(90, 100)).toBe(0);
    expect(otherFilesOf(null, 100)).toBeNull();
    expect(otherTypesOf(body(0).PrimaryQueryResult.RefinementResults.Refiners[1]!.Entries)).toEqual({ txt: 25, zip: 5 });
    expect(otherTypesOf([{ RefinementName: "", RefinementCount: 2 }, { RefinementName: ".PDF", RefinementCount: 3 }])).toEqual({ "(none)": 2 });
  });

  it("reads the counts and the newest files with GET, page by page up to the limit", async () => {
    const page1 = body(130, { Table: { Rows: [row("a.txt", "txt", "2026-12-01T10:00:00Z"), row("b.zip", "zip", "2026-11-30T10:00:00Z")] } });
    const page2 = body(130, { Table: { Rows: { results: [row("c.txt", "txt", "2026-11-29T10:00:00Z")] } } });
    const f = fakeFetch({
      [labelQueryUrl(SITE)]: [{ status: 200, body: body(100) }],
      [documentQueryUrl(SITE)]: [{ status: 200, body: body(130) }],
      [otherListUrl(SITE, 0, 3)]: [{ status: 200, body: page1 }],
      [otherListUrl(SITE, 2, 1)]: [{ status: 200, body: page2 }],
    });
    const c = new ReadOnlyClient({ fetch: f.fetch, token: async () => "t" });
    const got = await collectLabels(c, { id: "s1", url: SITE }, new Map(), 3);
    expect(got).toMatchObject({ files: 100, otherFiles: 30, otherTypes: { txt: 25, zip: 5 }, complete: true });
    expect(got.otherList).toEqual([
      { name: "a.txt", type: "txt", url: `${SITE}/Shared Documents/a.txt`, modified: "2026-12-01T10:00:00Z" },
      { name: "b.zip", type: "zip", url: `${SITE}/Shared Documents/b.zip`, modified: "2026-11-30T10:00:00Z" },
      { name: "c.txt", type: "txt", url: `${SITE}/Shared Documents/c.txt`, modified: "2026-11-29T10:00:00Z" },
    ]);
    expect(f.calls.every((x) => x.method === "GET")).toBe(true);
  });

  it("keeps the label counts when a later request fails", async () => {
    const g = fakeFetch({ [labelQueryUrl(SITE)]: [{ status: 200, body: body(100) }] });
    const d = new ReadOnlyClient({ fetch: g.fetch, token: async () => "t" });
    expect(await collectLabels(d, { id: "s1", url: SITE }, new Map(), 3)).toMatchObject({ files: 100, otherFiles: null, otherTypes: null, otherList: null });
    // Counts read, list failed: the counts stay, the list is null.
    const h = fakeFetch({ [labelQueryUrl(SITE)]: [{ status: 200, body: body(100) }], [documentQueryUrl(SITE)]: [{ status: 200, body: body(130) }] });
    const e = new ReadOnlyClient({ fetch: h.fetch, token: async () => "t" });
    expect(await collectLabels(e, { id: "s1", url: SITE }, new Map(), 3)).toMatchObject({ otherFiles: 30, otherTypes: { txt: 25, zip: 5 }, otherList: null });
  });

  it("reads a file from a search row; a row without an address is skipped", () => {
    expect(otherFileOf(new Map([["Path", `${SITE}/x/report`], ["FileExtension", ""], ["Filename", null], ["LastModifiedTime", null]]))).toEqual({ name: "report", type: "(none)", url: `${SITE}/x/report`, modified: null });
    expect(otherFileOf(new Map([["Filename", "a.txt"]]))).toBeNull();
  });
});
