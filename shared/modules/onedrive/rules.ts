// OneDrive module rules: findings for one OneDrive. Pure, no I/O. Total over FindingKind, so a new
// kind does not compile until it names its level and wording. A fact that is not known never fires
// a rule, and a deleted OneDrive gets none: the report keeps it only until it is removed for good.
import { DAY_MS, rulesVersion, sortByRisk, type Finding, type RiskRule } from "../../findings";
import { LIMITS as SP_LIMITS } from "../sharepoint/rules";
import { holdsData, usedShare, type OneDrive, type OneDriveBundle } from "./model";

export type FindingKind = "ownerDisabled" | "ownerNotFound" | "inactiveOneDrive" | "storageNearlyFull" | "guestOwner";

export const RULES: Record<FindingKind, RiskRule> = {
  ownerDisabled: { level: "medium", title: "OneDrive of a disabled account", why: "The owner's account is disabled, but the OneDrive still holds files that may be shared; give a manager access, keep what is needed and let the retention policy remove the rest." },
  ownerNotFound: { level: "medium", title: "OneDrive without a known owner", why: "The owner in the usage report is not in the directory (deleted or renamed); nobody manages the files and their sharing. Give a manager access or check the retention policy." },
  inactiveOneDrive: { level: "low", title: "Inactive OneDrive", why: "Nobody used the OneDrive for a long time, but its files and sharing links stay; check that it is still needed." },
  storageNearlyFull: { level: "low", title: "OneDrive storage nearly full", why: "The OneDrive uses most of its storage; the owner cannot add files soon. Clean it up or raise the allocation." },
  guestOwner: { level: "low", title: "OneDrive of a guest", why: "A guest account owns a OneDrive in the tenant; check that the guest still needs it and what it shares." },
};

export const LIMITS = {
  /** Days without activity in the usage report that make a OneDrive inactive: the same as for a
   *  SharePoint site, since a OneDrive is a site in the same kind of report. */
  inactiveDays: SP_LIMITS.inactiveDays,
  /** Share of the allocation above which storage is "nearly full". */
  fullShare: 0.9,
};

export const RULES_VERSION = rulesVersion(RULES, LIMITS);

const finding = (kind: FindingKind, d: OneDrive): Finding => ({
  id: `${kind}:${d.id}`, kind, level: RULES[kind].level, itemId: d.id, target: d.ownerUpn ?? d.url ?? d.id, count: d.files ?? 0,
});

/** True when `iso` is a date more than `days` before `now`; an unknown date is not. */
function olderThan(iso: string | null, days: number, now: number): boolean {
  const at = iso === null ? Number.NaN : Date.parse(iso);
  return !Number.isNaN(at) && now - at > days * DAY_MS;
}

/** The owner findings: only from a lookup the directory answered. */
function ownerFindings(d: OneDrive): FindingKind[] {
  if (d.lookup === "notFound") return ["ownerNotFound"];
  if (d.lookup !== "matched") return [];
  const out: FindingKind[] = [];
  if (d.enabled === false && holdsData(d)) out.push("ownerDisabled");
  if (d.guest === true) out.push("guestOwner");
  return out;
}

function useFindings(d: OneDrive, now: number): FindingKind[] {
  const out: FindingKind[] = [];
  if (olderThan(d.lastActivity, LIMITS.inactiveDays, now)) out.push("inactiveOneDrive");
  if ((usedShare(d) ?? 0) > LIMITS.fullShare) out.push("storageNearlyFull");
  return out;
}

export function findingsForBundle(b: OneDriveBundle, now: number): Finding[] {
  const d = b.onedrive;
  if (d.deleted === true) return [];
  return sortByRisk([...ownerFindings(d), ...useFindings(d, now)].map((k) => finding(k, d)));
}
