import { describe, expect, it } from "vitest";
import { demoTenant } from "./demo";
import { bundlesOf, siteBundleSchema, type LibraryLabels, type SiteBundle } from "./model";
import { folderOf, siteSections } from "./sections";

const SITE = "https://x.sharepoint.example/sites/finance";

const bundle = (labels: Partial<LibraryLabels>): SiteBundle => ({
  site: {
    id: "s1", url: SITE, title: "Finance", template: null, owners: [], lastActivity: null, storageBytes: null, fileCount: null,
    label: null, groupId: null, isTeam: false, readability: "full", readError: null, reportLinks: null, externalSharing: null,
  },
  links: [], broad: [],
  labels: [{ siteId: "s1", driveId: "*", library: "All libraries", files: 10, labelled: 5, byLabel: {}, complete: true, ...labels }],
});

const file = (name: string, type: string, folder = "Shared%20Documents/Exports") => ({ name, type, url: `${SITE}/${folder}/${name}`, modified: "2026-11-30T10:00:00Z" });

describe("SharePoint item sections", () => {
  it("groups the files that cannot take a label per type, most files first, each with its listed files", () => {
    const [s] = siteSections(bundle({ otherTypes: { zip: 2, txt: 5, png: 0 }, otherList: [file("a.txt", "txt"), file("b.zip", "zip"), file("c.txt", "txt")] }));
    expect(s!.groups.map((g) => [g.label, g.count, g.rows.length])).toEqual([[".txt", 5, 2], [".zip", 2, 1]]);
    expect(s!.groups[0]!.rows[0]).toEqual([
      { text: "a.txt", href: null },
      { text: "/Shared Documents/Exports", href: `${SITE}/Shared%20Documents/Exports` },
      { text: "30 Nov 2026", href: null },
    ]);
  });

  it("says when the list could not be read, and gives no section for a run without the counts", () => {
    expect(siteSections(bundle({ otherTypes: { txt: 5 }, otherList: null }))[0]!.intro).toContain("could not be read");
    expect(siteSections(bundle({}))).toEqual([]);
    expect(siteSections(bundle({ otherTypes: null }))).toEqual([]);
  });

  it("links only https folders", () => {
    const [s] = siteSections(bundle({ otherTypes: { txt: 1 }, otherList: [{ ...file("a.txt", "txt"), url: "javascript:alert(1)/a.txt" }] }));
    expect(s!.groups[0]!.rows[0]![1]!.href).toBeNull();
    expect(folderOf(`${SITE}/a/b.txt`)).toBe(`${SITE}/a`);
  });

  it("the demo tenant has valid counts and lists for every scanned site", () => {
    const bundles = bundlesOf(demoTenant());
    for (const b of bundles) expect(siteBundleSchema.parse(b)).toEqual(b);
    const sections = bundles.flatMap(siteSections);
    expect(sections.length).toBeGreaterThan(5);
    for (const s of sections) for (const g of s.groups) expect(g.rows.length).toBeLessThanOrEqual(g.count);
  });
});
