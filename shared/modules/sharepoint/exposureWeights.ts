// SharePoint exposure: the weight of each finding kind in a site's exposure score, and its part in
// Copilot readiness. One table, total over FindingKind, so a new kind does not compile until it
// names both. Only types come from rules.ts, so rules.ts can fold the table into RULES_VERSION and
// stored rows are built again when a weight changes.
import type { FindingKind } from "./rules";

/**
 * What a finding kind means for Copilot readiness: "reach" lets many people (or anyone) open the
 * content, "unlabelled" means the content carries no sensitivity label. A site with both is a
 * Copilot risk: Copilot can show its unprotected content to everyone it reaches.
 */
export type CopilotPart = "reach" | "unlabelled" | null;

export interface ExposureWeight {
  /** Points per kind present on the site; kinds of a higher risk level weigh more (test). */
  points: number;
  copilot: CopilotPart;
}

export const EXPOSURE_WEIGHTS: Record<FindingKind, ExposureWeight> = {
  anyoneEditLink: { points: 30, copilot: "reach" },
  anyoneLink: { points: 25, copilot: "reach" },
  everyone: { points: 25, copilot: "reach" },
  everyoneExceptExternal: { points: 20, copilot: "reach" },
  largeGroup: { points: 10, copilot: "reach" },
  unlabelledFiles: { points: 10, copilot: "unlabelled" },
  orgLinkNoExpiry: { points: 8, copilot: null },
  siteLabelBelowFiles: { points: 8, copilot: null },
  noOwner: { points: 8, copilot: null },
  siteAllowsAnyone: { points: 8, copilot: null },
  anyoneWithoutRestriction: { points: 3, copilot: null },
  siteLocked: { points: 1, copilot: null },
  noSiteLabel: { points: 3, copilot: null },
  siteLabelAboveFiles: { points: 2, copilot: null },
  singleOwner: { points: 2, copilot: null },
  inactive: { points: 2, copilot: null },
  // A site without a detailed read gets no score at all (exposure.ts): never a low one.
  notReadable: { points: 0, copilot: null },
  notScanned: { points: 0, copilot: null },
};

/** The highest score a site can get. */
export const EXPOSURE_MAX = 100;
