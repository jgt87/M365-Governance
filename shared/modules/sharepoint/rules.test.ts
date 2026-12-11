import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { countByLevel } from "../../findings";
import { topLevel } from "../../rows";
import { demoTenant } from "./demo";
import { bundlesOf, siteBundleSchema, type Site, type SiteBundle, type SitePs } from "./model";
import { findingsForBundle, LIMITS, REPORT_TARGET, RULES } from "./rules";

const NOW = Date.parse("2026-12-01T09:00:00Z");

function site(over: Partial<Site> = {}): Site {
  return {
    id: "s1", url: "https://x.sharepoint.example/sites/a", title: "A", template: null,
    owners: [{ name: "A", email: null }, { name: "B", email: null }],
    lastActivity: "2026-11-30", storageBytes: 0, fileCount: 0,
    label: { id: "l", name: "Internal" }, groupId: null, isTeam: false,
    readability: "full", readError: null, reportLinks: null, externalSharing: null, ...over,
  };
}

const bundle = (over: Partial<SiteBundle> = {}): SiteBundle => ({ site: site(), links: [], labels: [], broad: [], ...over });
const kinds = (b: SiteBundle) => findingsForBundle(b, NOW).map((f) => f.kind);

describe("SharePoint rules", () => {
  it("a clean site has no findings", () => {
    expect(kinds(bundle())).toEqual([]);
  });

  it("flags owner, label and activity gaps", () => {
    expect(kinds(bundle({ site: site({ owners: [], label: null, lastActivity: "2026-01-01" }) })).sort()).toEqual(["inactive", "noOwner", "noSiteLabel"]);
    expect(kinds(bundle({ site: site({ owners: [{ name: "A", email: null }] }) }))).toEqual(["singleOwner"]);
  });

  it("compares the site label with the most sensitive file label", () => {
    const lib = (top: { name: string; sensitivity: number } | null, complete = true) => ({ siteId: "s1", driveId: "d", library: "Docs", files: 10, labelled: 10, byLabel: {}, complete, top });
    const at = (sensitivity: number | null | undefined, ...labels: ReturnType<typeof lib>[]) =>
      findingsForBundle(bundle({ site: site({ label: { id: "l", name: "Internal", sensitivity } }), labels }), NOW);
    const conf = { name: "Confidential", sensitivity: 2 };
    // Files more sensitive than the site, also when the site has no label.
    expect(at(1, lib(conf)).map((f) => [f.kind, f.level, f.target])).toEqual([["siteLabelBelowFiles", "medium", "Site: Internal; files up to: Confidential"]]);
    expect(kinds(bundle({ site: site({ label: null }), labels: [lib(conf)] })).sort()).toEqual(["noSiteLabel", "siteLabelBelowFiles"]);
    // No file as sensitive as the site.
    expect(at(3, lib(conf)).map((f) => [f.kind, f.level])).toEqual([["siteLabelAboveFiles", "low"]]);
    // A match, an unknown value or incomplete counts make no finding.
    expect(at(2, lib(conf))).toEqual([]);
    expect(at(null, lib(conf))).toEqual([]);
    expect(at(undefined, lib(conf))).toEqual([]);
    expect(at(1, lib(conf, false))).toEqual([]);
    expect(at(1, lib(null))).toEqual([]);
    // The most sensitive library counts.
    expect(at(2, lib({ name: "Internal", sensitivity: 1 }), lib({ name: "Secret", sensitivity: 3 })).map((f) => f.kind)).toEqual(["siteLabelBelowFiles"]);
  });

  it("rates link scope and type", () => {
    const base = { siteId: "s1", itemId: "i", itemPath: "/f.docx", isFolder: false, hasPassword: false, recipients: 0 };
    const links = [
      { ...base, id: "1", scope: "anonymous" as const, type: "edit", expires: null },
      { ...base, id: "2", scope: "anonymous" as const, type: "view", expires: null },
      { ...base, id: "3", scope: "organization" as const, type: "view", expires: null },
      { ...base, id: "4", scope: "organization" as const, type: "view", expires: "2027-01-01T00:00:00Z" },
      { ...base, id: "5", scope: "users" as const, type: "edit", expires: null },
    ];
    expect(kinds(bundle({ links }))).toEqual(["anyoneEditLink", "anyoneLink", "orgLinkNoExpiry"]);
  });

  it("counts large groups only at or above the limit", () => {
    const g = { siteId: "s1", principal: "largeGroup" as const, principalName: "G", role: "Read", path: "/" };
    expect(kinds(bundle({ broad: [{ ...g, memberCount: LIMITS.largeGroupMembers - 1 }] }))).toEqual([]);
    expect(kinds(bundle({ broad: [{ ...g, memberCount: LIMITS.largeGroupMembers }] }))).toEqual(["largeGroup"]);
  });

  it("flags libraries where half or more files are unlabelled", () => {
    const lib = { siteId: "s1", driveId: "d", library: "Documents", byLabel: {}, complete: true };
    expect(kinds(bundle({ labels: [{ ...lib, files: 10, labelled: 6 }] }))).toEqual([]);
    expect(kinds(bundle({ labels: [{ ...lib, files: 10, labelled: 5 }] }))).toEqual(["unlabelledFiles"]);
    expect(kinds(bundle({ labels: [{ ...lib, files: 0, labelled: 0 }] }))).toEqual([]);
  });

  it("never treats a site it cannot read as safe (D-005)", () => {
    const f = findingsForBundle(bundle({ site: site({ readability: "none", reportLinks: { anonymous: 3, organization: 0, guest: 0, member: 0 } }) }), NOW);
    expect(f.map((x) => x.kind).sort()).toEqual(["anyoneLink", "notReadable"]);
    expect(f.find((x) => x.kind === "anyoneLink")).toMatchObject({ target: REPORT_TARGET, count: 3 });
  });

  it("sorts high before medium before low and reports the worst level", () => {
    const f = findingsForBundle(bundle({ site: site({ owners: [], label: null }), broad: [{ siteId: "s1", principal: "everyone", principalName: "Everyone", memberCount: null, role: "Read", path: "/" }] }), NOW);
    expect(f.map((x) => x.level)).toEqual(["high", "medium", "low"]);
    expect(topLevel(f)).toBe("high");
    expect(topLevel([])).toBeNull();
    expect(countByLevel(f)).toEqual({ high: 1, medium: 1, low: 1 });
  });

  it("every rule has a title and a reason", () => {
    for (const r of Object.values(RULES)) expect(r.title.length * r.why.length).toBeGreaterThan(0);
  });

  it("the demo generator keeps its draw order (golden hashes)", () => {
    const hash = (seed: number) => {
      const t = demoTenant(seed);
      // Fields that draw no random number are left out: label sensitivity values, the top file label
      // and the files that cannot take a label (count, per type, list).
      const sites = t.sites.map((s) => (s.label ? { ...s, label: { id: s.label.id, name: s.label.name } } : s));
      const labels = t.labels.map(({ top: _top, otherFiles: _other, otherTypes: _types, otherList: _list, ...rest }) => rest);
      return createHash("sha256").update(JSON.stringify({ sites, links: t.links, labels, broad: t.broad })).digest("hex").slice(0, 16);
    };
    expect([1, 7, 42].map(hash)).toEqual(["bcbc44134e2618c9", "c3228a70f937e24b", "731eb390fc699115"]);
  });

  it("the demo tenant is valid, fictional and stable", () => {
    const a = demoTenant();
    for (const b of bundlesOf(a)) expect(siteBundleSchema.parse(b)).toEqual(b);
    expect(demoTenant()).toEqual(a);
    expect(JSON.stringify(a)).not.toMatch(/@(?![a-z-]+\.example)/);
    expect(bundlesOf(a).flatMap((b) => findingsForBundle(b, NOW)).length).toBeGreaterThan(10);
  });
});

/** PowerShell facts of a site that raise nothing. */
const PS: SitePs = {
  state: "read", readAt: "2026-12-01T09:00:00Z", note: null, sharing: "externalUserSharingOnly", tenantSharing: "externalUserSharingOnly",
  unmanagedDevices: "AllowLimitedAccess", lockState: "Unlock", restricted: true,
};
const anyone = { id: "k", siteId: "s1", itemId: "i", itemPath: "/a.docx", isFolder: false, scope: "anonymous" as const, type: "view", expires: null, hasPassword: false, recipients: 0 };
const psKinds = (ps: Partial<SitePs>, over: Partial<SiteBundle> = {}) => kinds(bundle({ ps: { ...PS, ...ps }, ...over })).filter((k) => !k.startsWith("anyoneLink"));

describe("SharePoint rules from PowerShell (D-026)", () => {
  it("flag a site that allows Anyone links, a locked site, and Anyone links without restricted access", () => {
    expect(psKinds({})).toEqual([]);
    expect(psKinds({ sharing: "externalUserAndGuestSharing" })).toEqual(["siteAllowsAnyone"]);
    expect(psKinds({ sharing: "disabled" })).toEqual([]);
    expect(psKinds({ sharing: "externalUserAndGuestSharing", tenantSharing: "externalUserAndGuestSharing" })).toEqual(["siteAllowsAnyone"]);
    expect(psKinds({ sharing: "externalUserSharingOnly", tenantSharing: "disabled" })).toEqual([]);
    expect(psKinds({ sharing: null })).toEqual([]);
    expect(psKinds({ lockState: "NoAccess" })).toEqual(["siteLocked"]);
    expect(psKinds({ lockState: "ReadOnly" })).toEqual(["siteLocked"]);
    expect(psKinds({ restricted: false })).toEqual([]); // no Anyone link
    expect(psKinds({ restricted: false }, { links: [anyone] })).toEqual(["anyoneWithoutRestriction"]);
    expect(psKinds({ restricted: false }, { site: site({ reportLinks: { anonymous: 2, organization: 0, guest: 0, member: 0 } }) })).toEqual(["anyoneWithoutRestriction"]);
    expect([RULES.siteAllowsAnyone.level, RULES.siteLocked.level, RULES.anyoneWithoutRestriction.level]).toEqual(["medium", "low", "low"]);
  });

  it("make no finding from a fact not read: no session, a failed read, an unknown value, or no facts", () => {
    const open: Partial<SitePs> = { sharing: "externalUserAndGuestSharing", lockState: "NoAccess", restricted: false };
    for (const state of ["notConnected", "notReadable"] as const) expect(psKinds({ ...open, state }, { links: [anyone] })).toEqual([]);
    expect(psKinds({ sharing: null, tenantSharing: "disabled" })).toEqual([]);
    expect(psKinds({ sharing: null, tenantSharing: "externalUserAndGuestSharing", lockState: null, restricted: null }, { links: [anyone] })).toEqual([]);
    expect(kinds(bundle({ links: [anyone] })).filter((k) => !k.startsWith("anyoneLink"))).toEqual([]);
  });

  it("the demo reads every site as if connected, from its own generator, and shows each new kind", () => {
    const t = demoTenant();
    expect(Object.keys(t.ps ?? {})).toEqual(t.sites.map((s) => s.id));
    const all = new Set(bundlesOf(t).flatMap((b) => findingsForBundle(b, NOW)).map((f) => f.kind));
    for (const k of ["siteAllowsAnyone", "siteLocked", "anyoneWithoutRestriction"]) expect(all.has(k), k).toBe(true);
    for (const b of bundlesOf(t)) expect(siteBundleSchema.parse(b)).toEqual(b);
  });
});
