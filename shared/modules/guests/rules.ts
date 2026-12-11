// Guests module rules: findings for one guest. Pure, no I/O. Total over FindingKind, so a new kind
// does not compile until it names its level and wording.
import { DAY_MS, rulesVersion, sortByRisk, type Finding, type RiskRule } from "../../findings";
import { guestDomain, type Guest, type GuestBundle } from "./model";

export type FindingKind = "inactiveGuest" | "manyGroups" | "inviteNotAccepted";

export const RULES: Record<FindingKind, RiskRule> = {
  inactiveGuest: { level: "medium", title: "Guest not signed in", why: "The guest has not signed in for a long time and can still reach what the tenant shares with them; remove the guest or check that access is still needed." },
  manyGroups: { level: "medium", title: "Guest in many groups", why: "The guest is a member of many groups and so reaches their sites, teams and mail; check each membership." },
  inviteNotAccepted: { level: "low", title: "Invite not accepted", why: "The invite was sent long ago and the guest never accepted it; remove the guest, or send the invite again if it is still needed." },
};

export const LIMITS = {
  /** Days without a sign-in that make a guest "not signed in"; a guest made more recently is not flagged. */
  inactiveDays: 90,
  /** Direct group memberships at or above this number make "in many groups". */
  manyGroups: 10,
  /** Days an invite may wait for acceptance before it is a finding. */
  pendingDays: 30,
};

export const RULES_VERSION = rulesVersion(RULES, LIMITS);

const finding = (kind: FindingKind, g: Guest): Finding => ({
  id: `${kind}:${g.id}`, kind, level: RULES[kind].level, itemId: g.id, target: guestDomain(g) ?? g.upn, count: g.groups.length,
});

/** True when `iso` is a date more than `days` before `now`. */
function olderThan(iso: string | null, days: number, now: number): boolean {
  const at = iso === null ? Number.NaN : Date.parse(iso);
  return !Number.isNaN(at) && now - at > days * DAY_MS;
}

/** Known sign-in, accepted or no invite, account older than the limit, and no sign-in within it. */
function inactive(g: Guest, now: number): boolean {
  if (!g.enabled || !g.signInKnown || g.invite === "PendingAcceptance") return false;
  if (g.created !== null && !olderThan(g.created, LIMITS.inactiveDays, now)) return false;
  return g.lastSignIn === null || olderThan(g.lastSignIn, LIMITS.inactiveDays, now);
}

function guestFindings(g: Guest, now: number): Finding[] {
  const out: Finding[] = [];
  if (g.invite === "PendingAcceptance" && olderThan(g.inviteChanged ?? g.created, LIMITS.pendingDays, now)) out.push(finding("inviteNotAccepted", g));
  if (inactive(g, now)) out.push(finding("inactiveGuest", g));
  if (g.groupsKnown && g.groups.length >= LIMITS.manyGroups) out.push(finding("manyGroups", g));
  return out;
}

export function findingsForBundle(b: GuestBundle, now: number): Finding[] {
  return sortByRisk(guestFindings(b.guest, now));
}
