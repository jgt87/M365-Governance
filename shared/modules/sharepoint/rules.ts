// SharePoint module risk rules: findings from what a run read for one site. Pure, no I/O.
// Each finding kind has one entry in RULES (total over FindingKind), so a new kind does not
// compile until it names its level and wording.
import { DAY_MS, rulesVersion, sortByRisk, type Finding, type RiskRule } from "../../findings";
import { EXPOSURE_WEIGHTS } from "./exposureWeights";
import { ANYONE_SHARING } from "../tenant/psNames";
import type { LockState } from "../tenant/psNames";
import { EDIT_LINK, type BroadGrant, type LibraryLabels, type LinkScope, type SharingLink, type Site, type SiteBundle, type SitePs } from "./model";

export type FindingKind =
  | "anyoneLink"
  | "anyoneEditLink"
  | "orgLinkNoExpiry"
  | "everyone"
  | "everyoneExceptExternal"
  | "largeGroup"
  | "noSiteLabel"
  | "unlabelledFiles"
  | "siteLabelBelowFiles"
  | "siteLabelAboveFiles"
  | "noOwner"
  | "singleOwner"
  | "inactive"
  | "notReadable"
  | "notScanned"
  | "siteAllowsAnyone"
  | "siteLocked"
  | "anyoneWithoutRestriction";

export const RULES: Record<FindingKind, RiskRule> = {
  anyoneEditLink: { level: "high", title: "Anyone link that can edit", why: "Anyone with the link can change or delete the content, without signing in." },
  anyoneLink: { level: "high", title: "Anyone link", why: "Anyone with the link can open the content, without signing in." },
  everyone: { level: "high", title: "Open to Everyone", why: "All users, guests included, can reach this content." },
  everyoneExceptExternal: { level: "high", title: "Open to Everyone except external users", why: "Every employee can reach this content, and Copilot can show it to them." },
  largeGroup: { level: "medium", title: "Open to a large group", why: "A group above the size limit has access; few members may need it." },
  orgLinkNoExpiry: { level: "medium", title: "Organisation link without expiry", why: "Every employee with the link can open the content, with no end date." },
  unlabelledFiles: { level: "medium", title: "Many files without a sensitivity label", why: "Unlabelled files get no protection from label policies or DLP rules for labels." },
  siteLabelBelowFiles: { level: "medium", title: "Site label below its files' labels", why: "Files carry a more sensitive label than the site, so the site's sharing and access settings are too open for them." },
  siteLabelAboveFiles: { level: "low", title: "Site label above its files' labels", why: "No file carries a label as sensitive as the site's; the site label or the file labels may be wrong." },
  noOwner: { level: "medium", title: "Site without an owner", why: "Nobody is responsible for who has access." },
  noSiteLabel: { level: "low", title: "Site without a sensitivity label", why: "The site's sharing and access settings are not set by a label." },
  singleOwner: { level: "low", title: "Site with one owner", why: "Access decisions stop when that person leaves." },
  inactive: { level: "low", title: "Inactive site", why: "No activity for a long time; the content may be stale but still shared." },
  notReadable: { level: "medium", title: "Not readable", why: "The signed-in account cannot read this site, so its sharing is unknown. This does not mean it is safe." },
  // From PowerShell's Get-SPOSite (D-026); only when the session read the site, never without one.
  siteAllowsAnyone: { level: "medium", title: "Site allows Anyone links", why: "The site's external sharing setting allows Anyone links, so a file on it can be opened by whoever has the link, without signing in." },
  siteLocked: { level: "low", title: "Site locked", why: "The site is locked (no access or read only); check that the lock is meant and that its owners know." },
  anyoneWithoutRestriction: { level: "low", title: "Anyone links without restricted access control", why: "The site has Anyone links and no restricted access control, so nothing limits the site to the groups that need it." },
  notScanned: { level: "low", title: "Scan due", why: "The detailed scan has not read this site since its last activity. Its other findings come from its last scan (see Scanned), or from the usage report when it was never scanned. A later run scans it." },
};

export const LIMITS = {
  /** A group at or above this member count counts as "large". */
  largeGroupMembers: 500,
  /** Share of unlabelled files that makes a finding. */
  unlabelledShare: 0.5,
  /** Days without activity that make a site inactive. */
  inactiveDays: 180,
};

// The exposure weights are part of the rules: a changed weight builds stored rows again.
export const RULES_VERSION = rulesVersion(RULES, { ...LIMITS, exposure: EXPOSURE_WEIGHTS });


/** Target text for a finding counted by the usage report instead of a detailed read. */
export const REPORT_TARGET = "Counted by the usage report";

const finding = (kind: FindingKind, siteId: string, key: string, target: string, count: number): Finding => ({
  id: `${kind}:${siteId}:${key}`, kind, level: RULES[kind].level, itemId: siteId, target, count,
});

const UNREAD_KIND: Partial<Record<Site["readability"], FindingKind>> = { none: "notReadable", pending: "notScanned" };

/** A site without a detailed read: say why, and use the report's link count (D-005, D-007). */
function unreadableFindings(site: Site): Finding[] {
  const kind = UNREAD_KIND[site.readability];
  if (!kind) return [];
  const out = [finding(kind, site.id, "", "", 1)];
  const anonymous = site.reportLinks?.anonymous ?? 0;
  if (anonymous > 0) out.push(finding("anyoneLink", site.id, REPORT_TARGET, REPORT_TARGET, anonymous));
  return out;
}

function ownerKind(owners: number): FindingKind | null {
  if (owners === 0) return "noOwner";
  return owners === 1 ? "singleOwner" : null;
}

/** Whether a site is inactive (no activity for LIMITS.inactiveDays); "unknown" without a readable activity date. */
export function inactiveState(lastActivity: string | null, now: number): "yes" | "no" | "unknown" {
  const at = lastActivity ? Date.parse(lastActivity) : Number.NaN;
  if (Number.isNaN(at)) return "unknown";
  return now - at > LIMITS.inactiveDays * DAY_MS ? "yes" : "no";
}

function siteFindings(site: Site, now: number): Finding[] {
  const kinds: (FindingKind | null)[] = [
    ownerKind(site.owners.length),
    site.label ? null : "noSiteLabel",
    inactiveState(site.lastActivity, now) === "yes" ? "inactive" : null,
  ];
  const plain = kinds.filter((k): k is FindingKind => k !== null).map((k) => finding(k, site.id, "", "", 1));
  return [...unreadableFindings(site), ...plain];
}

function linkKind(scope: LinkScope, type: string, expires: string | null): FindingKind | null {
  if (scope === "anonymous") return type === EDIT_LINK ? "anyoneEditLink" : "anyoneLink";
  if (scope === "organization" && !expires) return "orgLinkNoExpiry";
  return null;
}

/** The finding a link makes, or null; its id is `${kind}:${siteId}:${link.id}`. */
export function linkFinding(l: SharingLink): Finding | null {
  const kind = linkKind(l.scope, l.type, l.expires);
  return kind ? finding(kind, l.siteId, l.id, l.itemPath, 1) : null;
}

/** The finding a broad grant makes, or null (a group below the size limit). */
export function grantFinding(g: BroadGrant): Finding | null {
  if (g.principal === "largeGroup" && (g.memberCount ?? 0) < LIMITS.largeGroupMembers) return null;
  return finding(g.principal, g.siteId, `${g.path}:${g.principalName}`, g.path, g.memberCount ?? 1);
}

/** The finding a label count makes, or null. */
export function labelFinding(lib: LibraryLabels): Finding | null {
  if (lib.files === 0 || (lib.files - lib.labelled) / lib.files < LIMITS.unlabelledShare) return null;
  return finding("unlabelledFiles", lib.siteId, lib.driveId, lib.library, lib.files - lib.labelled);
}

const present = <T,>(x: T | null): x is T => x !== null;

/** The most sensitive file label over the site's complete counts, or null. */
function topFileLabel(labels: LibraryLabels[]): NonNullable<LibraryLabels["top"]> | null {
  return labels.reduce<NonNullable<LibraryLabels["top"]> | null>((best, l) => (l.complete && l.top && (!best || l.top.sensitivity > best.sensitivity) ? l.top : best), null);
}

/**
 * The site's label against its most sensitive file label: they should be the same. Below: the
 * files are more sensitive than the site (also when the site has no label). Above: no file is as
 * sensitive as the site. No finding when either value is unknown.
 */
export function siteLabelFinding(b: SiteBundle): Finding | null {
  const top = topFileLabel(b.labels);
  const label = b.site.label;
  const rank = label ? (label.sensitivity ?? null) : Number.NEGATIVE_INFINITY;
  if (!top || rank === null || rank === top.sensitivity) return null;
  const kind: FindingKind = rank < top.sensitivity ? "siteLabelBelowFiles" : "siteLabelAboveFiles";
  return finding(kind, b.site.id, "", `Site: ${label?.name ?? "no label"}; files up to: ${top.name}`, 1);
}

/** Lock states that keep people out of the site or stop changes (LockState). */
const LOCKED = new Set<LockState>(["NoAccess", "ReadOnly"]);

/** Anyone links on the site: read by the scan, or counted by the usage report. */
const hasAnyoneLinks = (b: SiteBundle) => b.links.some((l) => l.scope === "anonymous") || (b.site.reportLinks?.anonymous ?? 0) > 0;

/** The site's own sharing setting allows Anyone links (operator "2a", 2026-12-11); false when unknown. */
const allowsAnyone = (ps: SitePs): boolean => ps.sharing === ANYONE_SHARING;

/**
 * Findings from the site's PowerShell facts (D-026): only from facts PowerShell read. Not
 * connected, not readable or a value not known makes none: unknown, never safe and never a gap.
 */
export function psFindings(b: SiteBundle): Finding[] {
  const ps = b.ps;
  if (ps?.state !== "read") return [];
  const kinds: (FindingKind | null)[] = [
    allowsAnyone(ps) ? "siteAllowsAnyone" : null,
    ps.lockState !== null && LOCKED.has(ps.lockState) ? "siteLocked" : null,
    ps.restricted === false && hasAnyoneLinks(b) ? "anyoneWithoutRestriction" : null,
  ];
  return kinds.filter((k): k is FindingKind => k !== null).map((k) => finding(k, b.site.id, "", "", 1));
}

/** Every finding for one site, highest risk first. */
export function findingsForBundle(b: SiteBundle, now: number): Finding[] {
  return sortByRisk([
    ...siteFindings(b.site, now),
    ...b.links.map(linkFinding).filter(present),
    ...b.broad.map(grantFinding).filter(present),
    ...b.labels.map(labelFinding).filter(present),
    ...[siteLabelFinding(b)].filter(present),
    ...psFindings(b),
  ]);
}
