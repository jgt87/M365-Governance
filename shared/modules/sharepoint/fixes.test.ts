import { describe, expect, it } from "vitest";
import { FIX_COMMANDS } from "../../fixScript";
import { demoTenant } from "./demo";
import { SP_FIX, SP_FIXES } from "./fixes";
import { bundlesOf, type SharingLink, type SiteBundle } from "./model";
import { findingsForBundle, REPORT_TARGET, RULES } from "./rules";

const NOW = Date.parse("2026-12-01T09:00:00Z");

const link = (over: Partial<SharingLink> = {}): SharingLink => ({
  id: "perm-1", siteId: "s1", itemId: "i1", itemPath: "/sites/a/Shared Documents/plan.docx", isFolder: false,
  scope: "anonymous", type: "view", expires: null, hasPassword: false, recipients: 0, ...over,
});

const bundle = (links: SharingLink[], reportAnonymous = 0): SiteBundle => ({
  site: {
    id: "s1", url: "https://x.sharepoint.example/sites/a", title: "A", template: null,
    owners: [{ name: "A", email: null }, { name: "B", email: null }], lastActivity: "2026-11-30",
    storageBytes: 0, fileCount: 0, label: { id: "l", name: "Internal" }, groupId: null, isTeam: false,
    readability: reportAnonymous ? "pending" : "full", readError: null,
    reportLinks: reportAnonymous ? { anonymous: reportAnonymous, organization: 0, guest: 0, member: 0 } : null, externalSharing: null,
  },
  links, broad: [], labels: [],
});

const fixesOf = (b: SiteBundle) => findingsForBundle(b, NOW).map((f) => ({ kind: f.kind, ...SP_FIXES.fix(f, b) }));

describe("SharePoint fixes", () => {
  it("has a fix for every finding kind (total table)", () => {
    expect(Object.keys(SP_FIX).sort()).toEqual(Object.keys(RULES).sort());
  });

  it("removes an Anyone link of a file by its id, and of a folder with the folder command", () => {
    const [file] = fixesOf(bundle([link()]));
    expect(file!.command).toEqual({ name: "Remove-PnPFileSharingLink", args: { FileUrl: "/sites/a/Shared Documents/plan.docx", Identity: "perm-1" } });
    const [folder] = fixesOf(bundle([link({ isFolder: true, type: "edit", itemPath: "/sites/a/Shared Documents/Team" })]));
    expect(folder!.command).toEqual({ name: "Remove-PnPFolderSharingLink", args: { Folder: "/sites/a/Shared Documents/Team", Identity: "perm-1" } });
  });

  it("gives words only for Anyone links the usage report counted (no link id)", () => {
    const counted = fixesOf(bundle([], 3)).find((f) => f.kind === "anyoneLink");
    expect(counted?.command).toBeNull();
    expect(findingsForBundle(bundle([], 3), NOW).find((f) => f.kind === "anyoneLink")?.target).toBe(REPORT_TARGET);
  });

  it("uses only allowed commands over the whole demo tenant, and every fix says what to change", () => {
    for (const b of bundlesOf(demoTenant())) {
      for (const f of fixesOf(b)) {
        expect(f.change.length).toBeGreaterThan(10);
        if (f.command) expect(FIX_COMMANDS).toContain(f.command.name);
      }
    }
  });

  it("gives the site's address", () => {
    expect(SP_FIXES.address(bundle([]))).toBe("https://x.sharepoint.example/sites/a");
  });
});
