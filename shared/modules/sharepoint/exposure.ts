// SharePoint exposure score and Copilot readiness, per site and for the tenant. Pure, no I/O.
// Site score: for each finding kind on the site, its weight (exposureWeights.ts) times
// 1 + log10(number of findings of that kind), summed, rounded, capped at EXPOSURE_MAX.
// A site not read in full ("Not readable", "Scan due", "Partly read"; operator, 2026-12-11) gets
// no score but its reason: unknown is never shown as a low, safe-looking number (D-005).
// Tenant score: the mean of the scored sites.
import type { Finding } from "../../findings";
import { formatCount, formatNumber } from "../../format";
import type { Readability } from "../../model";
import type { SortValue } from "../../rows";
import { EXPOSURE_MAX, EXPOSURE_WEIGHTS, type ExposureWeight } from "./exposureWeights";
import type { FindingKind } from "./rules";
import { COPILOT_WORD, NO_SCORE_WORD, NOT_SCORED, SP_NOUN } from "./words";

/** The Sites view's cell keys for the score and Copilot readiness. */
export const EXPOSURE_KEY = "exposure";
export const COPILOT_KEY = "copilot";

export type CopilotState = keyof typeof COPILOT_WORD;

/** Readability without a detailed read of the site. */
const UNREAD: ReadonlySet<Readability> = new Set<Readability>(["none", "pending"]);

/** True when the site was not read in detail, so it has no score. */
export const isUnread = (r: Readability): boolean => UNREAD.has(r);

const weightOf = (f: Finding): ExposureWeight | undefined => EXPOSURE_WEIGHTS[f.kind as FindingKind];

function kindCounts(findings: Finding[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of findings) out.set(f.kind, (out.get(f.kind) ?? 0) + 1);
  return out;
}

/** Why a site has no score: every readability but a full read. */
export type NoScoreReason = keyof typeof NO_SCORE_WORD;
const NO_SCORE_REASONS = Object.keys(NO_SCORE_WORD) as NoScoreReason[];

/** The reason a site gets no score, or null when it was read in full and is scored. */
export const noScoreReason = (r: Readability): NoScoreReason | null => (r === "full" ? null : r);

/** The Exposure cell of a site with no score: "Not scored: partly read". */
export const noScoreText = (reason: NoScoreReason): string => `${NOT_SCORED}: ${NO_SCORE_WORD[reason]}`;

const REASON_BY_TEXT = new Map<SortValue, NoScoreReason>(NO_SCORE_REASONS.map((r) => [noScoreText(r), r]));

/** The site's exposure score, 0 to EXPOSURE_MAX, or null when the site was not read in full. */
export function siteExposure(readability: Readability, findings: Finding[]): number | null {
  if (noScoreReason(readability)) return null;
  let sum = 0;
  for (const [kind, n] of kindCounts(findings)) sum += (EXPOSURE_WEIGHTS[kind as FindingKind]?.points ?? 0) * (1 + Math.log10(n));
  return Math.min(EXPOSURE_MAX, Math.round(sum));
}

/**
 * Copilot readiness: "risk" when broad access or Anyone links meet unlabelled content. "clear" only
 * for a site read in full; a site read in part or not at all may hide either half, so "unknown".
 */
export function copilotState(readability: Readability, findings: Finding[]): CopilotState {
  if (isUnread(readability)) return "unknown";
  const parts = new Set(findings.map((f) => weightOf(f)?.copilot ?? null));
  if (parts.has("reach") && parts.has("unlabelled")) return "risk";
  return readability === "full" ? "clear" : "unknown";
}

/**
 * The Sites view's exposure cells for one site. A site with no score holds the reason as text
 * ("Not scored: not readable"), never a number: the cell shows it, and it sorts apart from scores.
 */
export function exposureCells(readability: Readability, findings: Finding[]): Record<string, SortValue> {
  const reason = noScoreReason(readability);
  return {
    [EXPOSURE_KEY]: reason ? noScoreText(reason) : siteExposure(readability, findings),
    [COPILOT_KEY]: COPILOT_WORD[copilotState(readability, findings)],
  };
}

export interface TenantExposure {
  /** The mean score of the scored sites, rounded; null when no site has a score. */
  score: number | null;
  scored: number;
  /** Sites with no score: not read in full. */
  unscored: number;
  /** The sites with no score, per reason. */
  noScore: Record<NoScoreReason, number>;
  /** Sites where broad access or Anyone links meet unlabelled content. */
  copilotRisk: number;
}

/** "12 sites have no score: 8 not readable, 3 scan due, 1 partly read" (reasons with 0 left out). */
export function noScoreLine(t: TenantExposure): string {
  const parts = NO_SCORE_REASONS.filter((r) => t.noScore[r] > 0).map((r) => `${formatNumber(t.noScore[r])} ${NO_SCORE_WORD[r]}`);
  return `${formatCount(t.unscored, SP_NOUN.site)} ${t.unscored === 1 ? "has" : "have"} no score: ${parts.join(", ")}`;
}

/** The tenant summary as label and text pairs: the dashboard's summary and any report write it the same way. */
export function tenantExposureFacts(t: TenantExposure): [string, string][] {
  const facts: [string, string][] = [
    ["Tenant exposure", t.score === null ? "No score: no site was read in full" : `${formatNumber(t.score)} of ${EXPOSURE_MAX}`],
    ["Copilot risk", formatCount(t.copilotRisk, SP_NOUN.site)],
  ];
  if (t.unscored > 0) facts.push([NOT_SCORED, noScoreLine(t)]);
  return facts;
}

/** The tenant's exposure from the Sites view's rows (their cells), so the server needs no bundle. */
export function tenantExposure(sites: Record<string, SortValue>[]): TenantExposure {
  const scores = sites.map((c) => c[EXPOSURE_KEY]).filter((v): v is number => typeof v === "number");
  const noScore = Object.fromEntries(NO_SCORE_REASONS.map((r) => [r, 0])) as Record<NoScoreReason, number>;
  for (const c of sites) {
    const reason = REASON_BY_TEXT.get(c[EXPOSURE_KEY] ?? null);
    if (reason) noScore[reason] += 1;
  }
  return {
    score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    scored: scores.length,
    unscored: sites.length - scores.length,
    noScore,
    copilotRisk: sites.filter((c) => c[COPILOT_KEY] === COPILOT_WORD.risk).length,
  };
}
