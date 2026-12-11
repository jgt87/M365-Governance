// Licenses module rules: findings for one product or one user. Pure, no I/O. Total over
// FindingKind, so a new kind does not compile until it names its level and wording.
import { DAY_MS, rulesVersion, sortByRisk, type Finding, type RiskRule } from "../../findings";
import { unusedOf, type LicenseBundle, type LicenseUser, type Product } from "./model";

export type FindingKind = "suspended" | "expiring" | "manyUnused" | "unused" | "disabledLicensed" | "inactiveLicensed" | "guestLicensed";

export const RULES: Record<FindingKind, RiskRule> = {
  suspended: { level: "high", title: "Subscription suspended", why: "Its users lose the services, or soon will; renew it or move them to another product." },
  expiring: { level: "medium", title: "Subscription expiring", why: "The subscription is in its grace period; it stops unless it is renewed." },
  manyUnused: { level: "medium", title: "Many unused licenses", why: "Licenses are paid for and not assigned to anyone." },
  unused: { level: "low", title: "Unused licenses", why: "A few licenses are paid for and not assigned to anyone." },
  disabledLicensed: { level: "medium", title: "Disabled account with a license", why: "Nobody can use this license; remove it or give it to someone else." },
  inactiveLicensed: { level: "medium", title: "License not used", why: "The user has had no activity or sign-in for a long time; the license may not be needed." },
  guestLicensed: { level: "low", title: "Guest with a license", why: "A guest holds a paid license; check that this is intended." },
};

export const LIMITS = {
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

function userFindings(u: LicenseUser, now: number): Finding[] {
  if (!u.products.length) return [];
  const target = u.products.join(", ");
  const out: Finding[] = [];
  if (!u.enabled) out.push(finding("disabledLicensed", u.id, target, u.products.length));
  const seen = lastSeen(u);
  if (u.enabled && seen !== undefined && (seen === null || now - Date.parse(seen) > LIMITS.inactiveDays * DAY_MS)) {
    out.push(finding("inactiveLicensed", u.id, target, u.products.length));
  }
  if (u.guest) out.push(finding("guestLicensed", u.id, target, u.products.length));
  return out;
}

export function findingsForBundle(b: LicenseBundle, now: number): Finding[] {
  return sortByRisk(b.kind === "product" ? productFindings(b.product) : userFindings(b.user, now));
}
