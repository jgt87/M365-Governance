// Licenses module rules: findings for one product or one user. Pure, no I/O. Total over
// FindingKind, so a new kind does not compile until it names its level and wording.
import { DAY_MS, rulesVersion, sortByRisk, type Finding, type RiskRule } from "../../findings";
import { unusedOf, type LicenseBundle, type LicenseUser, type Product } from "./model";

export type FindingKind =
  | "suspended" | "expiring" | "manyUnused" | "unused" | "disabledLicensed" | "inactiveLicensed" | "guestLicensed"
  | "licenseAfterLeave" | "enabledAfterLeave" | "leavingSoon" | "sharedMailboxLicensed";

export const RULES: Record<FindingKind, RiskRule> = {
  suspended: { level: "high", title: "Subscription suspended", why: "Its users lose the services, or soon will; renew it or move them to another product." },
  expiring: { level: "medium", title: "Subscription expiring", why: "The subscription is in its grace period; it stops unless it is renewed." },
  manyUnused: { level: "medium", title: "Many unused licenses", why: "Licenses are paid for and not assigned to anyone." },
  unused: { level: "low", title: "Unused licenses", why: "A few licenses are paid for and not assigned to anyone." },
  disabledLicensed: { level: "medium", title: "Disabled account with a license", why: "Nobody can use this license; remove it or give it to someone else." },
  inactiveLicensed: { level: "medium", title: "License not used", why: "The user has had no activity or sign-in for a long time; the license may not be needed." },
  guestLicensed: { level: "low", title: "Guest with a license", why: "A guest holds a paid license; check that this is intended." },
  // The end date (D-024, operator "2a"): medium, medium, low.
  licenseAfterLeave: { level: "medium", title: "License after the end date", why: "The person's end date has passed and the account still holds a license; remove it or give it to someone else." },
  enabledAfterLeave: { level: "medium", title: "Account enabled after the end date", why: "The person's end date has passed and the account can still sign in; disable it, or correct the date." },
  leavingSoon: { level: "low", title: "End date soon", why: "The person leaves soon; plan to take back the license." },
  // From Exchange Online PowerShell (D-026); only when the session read the list of shared mailboxes.
  sharedMailboxLicensed: {
    level: "low", title: "Shared mailbox holds a license",
    why: "A shared mailbox under 50 GB needs no license. Keep it only when the mailbox is larger, has an archive or a hold, or someone signs in to it.",
  },
};

export const LIMITS = {
  /** An end date this many days ahead or fewer makes "End date soon". */
  leavingDays: 30,
  /** Unused licenses of one product at or above this number make a medium finding. */
  manyUnused: 10,
  /** Days without activity or sign-in that make a license "not used". */
  inactiveDays: 90,
};

export const RULES_VERSION = rulesVersion(RULES, LIMITS);


const finding = (kind: FindingKind, itemId: string, target: string, count: number): Finding => ({
  id: `${kind}:${itemId}`, kind, level: RULES[kind].level, itemId, target, count,
});

function productFindings(p: Product): Finding[] {
  const out: Finding[] = [];
  const title = p.title;
  if (p.status === "Suspended" || p.status === "LockedOut") out.push(finding("suspended", p.id, title, p.assigned));
  if (p.status === "Warning") out.push(finding("expiring", p.id, title, p.warning || p.assigned));
  const unused = unusedOf(p);
  if (unused > 0) out.push(finding(unused >= LIMITS.manyUnused ? "manyUnused" : "unused", p.id, title, unused));
  return out;
}

/** The latest known moment of use, or undefined when neither source is known. */
export function lastSeen(u: LicenseUser): string | null | undefined {
  const known = [u.activityKnown ? u.lastActivity : undefined, u.signInKnown ? u.lastSignIn : undefined].filter((v) => v !== undefined);
  if (!known.length) return undefined;
  return known.reduce<string | null>((best, v) => (v !== null && (best === null || v > best) ? v : best), null);
}

/** "past", "soon" (within LIMITS.leavingDays) or null, from a known end date. */
export function leaveState(u: LicenseUser, now: number): "past" | "soon" | null {
  if (!u.leaveKnown || !u.leaveDate) return null;
  const at = Date.parse(u.leaveDate);
  if (Number.isNaN(at)) return null;
  if (at <= now) return "past";
  return at - now <= LIMITS.leavingDays * DAY_MS ? "soon" : null;
}

function leaveFindings(u: LicenseUser, now: number, target: string): Finding[] {
  const state = leaveState(u, now);
  if (state === "soon") return [finding("leavingSoon", u.id, target, u.products.length)];
  if (state !== "past") return [];
  const out = [finding("licenseAfterLeave", u.id, target, u.products.length)];
  if (u.enabled) out.push(finding("enabledAfterLeave", u.id, target, u.products.length));
  return out;
}

function userFindings(u: LicenseUser, now: number): Finding[] {
  if (!u.products.length) return [];
  const target = u.products.join(", ");
  const out: Finding[] = leaveFindings(u, now, target);
  // A disabled account past its end date already has "License after the end date": same advice.
  if (!u.enabled && leaveState(u, now) !== "past") out.push(finding("disabledLicensed", u.id, target, u.products.length));
  const seen = lastSeen(u);
  if (u.enabled && seen !== undefined && (seen === null || now - Date.parse(seen) > LIMITS.inactiveDays * DAY_MS)) {
    out.push(finding("inactiveLicensed", u.id, target, u.products.length));
  }
  if (u.guest) out.push(finding("guestLicensed", u.id, target, u.products.length));
  return out;
}

/** A licensed shared mailbox: only from a "yes" PowerShell read; no session or a failed read is unknown, never a finding. */
function mailboxFindings(u: LicenseUser): Finding[] {
  if (u.sharedMailbox !== "yes" || !u.products.length) return [];
  return [finding("sharedMailboxLicensed", u.id, u.products.join(", "), u.products.length)];
}

export function findingsForBundle(b: LicenseBundle, now: number): Finding[] {
  return sortByRisk(b.kind === "product" ? productFindings(b.product) : [...userFindings(b.user, now), ...mailboxFindings(b.user)]);
}
