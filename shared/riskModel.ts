// Risk model: derives findings from a snapshot. Pure, no I/O.
// Each finding kind has one entry in RULES (total over FindingKind), so a new kind does not
// compile until it names its level and wording.
import type { LinkScope, Snapshot, Site } from "./model";

export const RISK_LEVELS = ["high", "medium", "low"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export type FindingKind =
  | "anyoneLink"
  | "anyoneEditLink"
  | "orgLinkNoExpiry"
  | "everyone"
  | "everyoneExceptExternal"
  | "largeGroup"
  | "noSiteLabel"
  | "unlabelledFiles"
  | "noOwner"
  | "singleOwner"
  | "inactive"
  | "notReadable";

export interface RiskRule {
  level: RiskLevel;
  title: string;
  why: string;
}

export const RULES: Record<FindingKind, RiskRule> = {
  anyoneEditLink: { level: "high", title: "Anyone link that can edit", why: "Anyone with the link can change or delete the content, without signing in." },
  anyoneLink: { level: "high", title: "Anyone link", why: "Anyone with the link can open the content, without signing in." },
  everyone: { level: "high", title: "Open to Everyone", why: "All users, guests included, can reach this content." },
  everyoneExceptExternal: { level: "high", title: "Open to Everyone except external users", why: "Every employee can reach this content, and Copilot can show it to them." },
  largeGroup: { level: "medium", title: "Open to a large group", why: "A group above the size limit has access; few members may need it." },
  orgLinkNoExpiry: { level: "medium", title: "Organisation link without expiry", why: "Every employee with the link can open the content, with no end date." },
  unlabelledFiles: { level: "medium", title: "Many files without a sensitivity label", why: "Unlabelled files get no protection from label policies or DLP rules for labels." },
  noOwner: { level: "medium", title: "Site without an owner", why: "Nobody is responsible for who has access." },
  noSiteLabel: { level: "low", title: "Site without a sensitivity label", why: "The site's sharing and access settings are not set by a label." },
  singleOwner: { level: "low", title: "Site with one owner", why: "Access decisions stop when that person leaves." },
  inactive: { level: "low", title: "Inactive site", why: "No activity for a long time; the content may be stale but still shared." },
  notReadable: { level: "medium", title: "Not readable", why: "The signed-in account cannot read this site, so its sharing is unknown. This does not mean it is safe." },
};

export const LIMITS = {
  /** A group at or above this member count counts as "large". */
  largeGroupMembers: 500,
  /** Share of unlabelled files that makes a finding. */
  unlabelledShare: 0.5,
  /** Days without activity that make a site inactive. */
  inactiveDays: 180,
};

export interface Finding {
  id: string;
  kind: FindingKind;
  level: RiskLevel;
  siteId: string;
  target: string;
  count: number;
}

const DAY_MS = 86_400_000;

/** Target text for a finding counted by the usage report instead of a detailed read. */
export const REPORT_TARGET = "Counted by the usage report";

const finding = (kind: FindingKind, siteId: string, key: string, target: string, count: number): Finding => ({
  id: `${kind}:${siteId}:${key}`, kind, level: RULES[kind].level, siteId, target, count,
});

/** A site the account cannot read: say so, and use the report's link count (D-005). */
function unreadableFindings(site: Site): Finding[] {
  if (site.readability !== "none") return [];
  const out = [finding("notReadable", site.id, "", "", 1)];
  const anonymous = site.reportLinks?.anonymous ?? 0;
  if (anonymous > 0) out.push(finding("anyoneLink", site.id, REPORT_TARGET, REPORT_TARGET, anonymous));
  return out;
}

function ownerKind(owners: number): FindingKind | null {
  if (owners === 0) return "noOwner";
  return owners === 1 ? "singleOwner" : null;
}

function siteFindings(site: Site, now: number): Finding[] {
  const kinds: (FindingKind | null)[] = [
    ownerKind(site.owners.length),
    site.label ? null : "noSiteLabel",
    site.lastActivity && now - Date.parse(site.lastActivity) > LIMITS.inactiveDays * DAY_MS ? "inactive" : null,
  ];
  const plain = kinds.filter((k): k is FindingKind => k !== null).map((k) => finding(k, site.id, "", "", 1));
  return [...unreadableFindings(site), ...plain];
}

function linkKind(scope: LinkScope, type: string, expires: string | null): FindingKind | null {
  if (scope === "anonymous") return type === "edit" ? "anyoneEditLink" : "anyoneLink";
  if (scope === "organization" && !expires) return "orgLinkNoExpiry";
  return null;
}

function linkFindings(snap: Snapshot): Finding[] {
  return snap.links.flatMap((l) => {
    const kind = linkKind(l.scope, l.type, l.expires);
    return kind ? [finding(kind, l.siteId, l.id, l.itemPath, 1)] : [];
  });
}

function broadFindings(snap: Snapshot): Finding[] {
  return snap.broad
    .filter((g) => g.principal !== "largeGroup" || (g.memberCount ?? 0) >= LIMITS.largeGroupMembers)
    .map((g) => finding(g.principal, g.siteId, `${g.path}:${g.principalName}`, g.path, g.memberCount ?? 1));
}

function labelFindings(snap: Snapshot): Finding[] {
  return snap.labels
    .filter((lib) => lib.files > 0 && (lib.files - lib.labelled) / lib.files >= LIMITS.unlabelledShare)
    .map((lib) => finding("unlabelledFiles", lib.siteId, lib.driveId, lib.library, lib.files - lib.labelled));
}

export function deriveFindings(snap: Snapshot, now: number = Date.now()): Finding[] {
  const out = [...snap.sites.flatMap((s) => siteFindings(s, now)), ...linkFindings(snap), ...broadFindings(snap), ...labelFindings(snap)];
  return sortByRisk(out);
}

const LEVEL_ORDER: Record<RiskLevel, number> = { high: 0, medium: 1, low: 2 };

export function sortByRisk(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.id.localeCompare(b.id));
}

/** The highest level among a site's findings, or null when it has none. */
export function siteLevel(findings: Finding[], siteId: string): RiskLevel | null {
  let best: RiskLevel | null = null;
  for (const f of findings) {
    if (f.siteId === siteId && (best === null || LEVEL_ORDER[f.level] < LEVEL_ORDER[best])) best = f.level;
  }
  return best;
}

export function countByLevel(findings: Finding[]): Record<RiskLevel, number> {
  const c: Record<RiskLevel, number> = { high: 0, medium: 0, low: 0 };
  for (const f of findings) c[f.level] += 1;
  return c;
}
