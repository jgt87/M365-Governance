// Groups module rules: findings for one group. Pure, no I/O. Total over FindingKind, so a new kind
// does not compile until it names its level and wording. A fact that is not known never fires a rule.
import { DAY_MS, rulesVersion, sortByRisk, type Finding, type RiskRule } from "../../findings";
import type { Group, GroupBundle } from "./model";

export type FindingKind = "noOwner" | "oneOwner" | "publicWithGuests" | "publicGroup" | "inactiveGroup";

export const RULES: Record<FindingKind, RiskRule> = {
  noOwner: { level: "high", title: "Group without owner", why: "Nobody manages the members, the guests or the content of this group or team; add at least two owners." },
  oneOwner: { level: "low", title: "Group with one owner", why: "The group depends on one person; when that person leaves, nobody manages it. Add a second owner." },
  publicWithGuests: { level: "medium", title: "Public group with guests", why: "Every person in the organization can join and read this group, and guests from outside are members; make it private or check the guests." },
  publicGroup: { level: "low", title: "Public group or team", why: "Every person in the organization can join the group and read its content; make it private if the content is not for everyone." },
  inactiveGroup: { level: "medium", title: "Inactive group or team", why: "The usage reports show no activity for a long time, but the group still gives its members access; archive or remove it, or check that it is still needed." },
};

export const LIMITS = {
  /** Days without activity in the usage reports that make a group inactive; a newer group is not flagged. */
  inactiveDays: 180,
};

export const RULES_VERSION = rulesVersion(RULES, LIMITS);

/** What each finding counts, in the findings view's Count column. */
const COUNT: Record<FindingKind, (g: Group) => number> = {
  noOwner: (g) => g.memberCount,
  oneOwner: (g) => g.ownerCount,
  publicWithGuests: (g) => g.guestCount,
  publicGroup: (g) => g.memberCount,
  inactiveGroup: (g) => g.memberCount,
};

const finding = (kind: FindingKind, g: Group): Finding => ({
  id: `${kind}:${g.id}`, kind, level: RULES[kind].level, itemId: g.id, target: g.mail ?? g.name, count: COUNT[kind](g),
});

/** True when `iso` is a date more than `days` before `now`. */
function olderThan(iso: string | null, days: number, now: number): boolean {
  const at = iso === null ? Number.NaN : Date.parse(iso);
  return !Number.isNaN(at) && now - at > days * DAY_MS;
}

/** Known activity, group older than the limit, and no activity within it. */
function inactive(g: Group, now: number): boolean {
  if (!g.activityKnown) return false;
  if (g.created !== null && !olderThan(g.created, LIMITS.inactiveDays, now)) return false;
  return g.lastActivity === null || olderThan(g.lastActivity, LIMITS.inactiveDays, now);
}

function ownerFindings(g: Group): Finding[] {
  if (!g.ownersKnown) return [];
  if (g.ownerCount === 0) return [finding("noOwner", g)];
  return g.ownerCount === 1 ? [finding("oneOwner", g)] : [];
}

/** A public group with guests gets the one finding that says so; without guests the plain one. */
function visibilityFindings(g: Group): Finding[] {
  if (g.visibility !== "Public") return [];
  return [finding(g.membersKnown && g.guestCount > 0 ? "publicWithGuests" : "publicGroup", g)];
}

export function findingsForBundle(b: GroupBundle, now: number): Finding[] {
  const g = b.group;
  return sortByRisk([...ownerFindings(g), ...visibilityFindings(g), ...(inactive(g, now) ? [finding("inactiveGroup", g)] : [])]);
}
