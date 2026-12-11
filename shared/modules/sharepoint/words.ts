// SharePoint module wording, shown by the server (rows, CSV) and the dashboard.
import type { Readability } from "../../model";
import type { LockState } from "../tenant/psNames";
import type { BroadPrincipal, LinkScope } from "./model";

export const SCOPE_WORD: Record<LinkScope, string> = { anonymous: "Anyone", organization: "Organisation", users: "Specific people" };

export const PRINCIPAL_WORD: Record<BroadPrincipal, string> = {
  everyone: "Everyone",
  everyoneExceptExternal: "Everyone except external users",
  largeGroup: "Large group",
};

const YES = "Yes";
const NO = "No";
const NOT_KNOWN = "Not known";

/** A site's "Copilot risk" cell (exposure.ts): unknown when the site was not read in full. */
export const COPILOT_WORD = { risk: YES, clear: NO, unknown: NOT_KNOWN } as const;

/** A site's "Inactive" cell (storage.ts): unknown when the usage report gives no activity date. */
export const INACTIVE_WORD = { yes: YES, no: NO, unknown: NOT_KNOWN } as const;

/** A yes-or-no fact of a site, such as restricted access control. */
export const YES_NO_WORD = { yes: YES, no: NO } as const;

/** A site's lock state as PowerShell names it (LockState). */
export const LOCK_WORD: Record<LockState, string> = { Unlock: "Not locked", NoAccess: "Locked: no access", ReadOnly: "Locked: read only" };

/** The labels of a site's PowerShell facts (Get-SPOSite, D-026) in the item panel. */
export const PS_FACT_LABEL = {
  readAt: "Read with PowerShell",
  sharing: "External sharing (PowerShell)",
  tenantSharing: "Tenant external sharing",
  lockState: "Lock state",
  restricted: "Restricted access control",
} as const;

/** A storage cell when the usage report gives no storage for the site: unknown, never 0. */
export const STORAGE_NOT_AVAILABLE = "Not available";

/** Why a site has no exposure score, by its readability (exposure.ts); total over the reasons. */
export const NO_SCORE_WORD: Record<Exclude<Readability, "full">, string> = { none: "not readable", pending: "scan due", partial: "partly read" };

/** The Exposure cell of a site with no score starts with this, then the reason. */
export const NOT_SCORED = "Not scored";

/** The name shown for a sensitivity label id that the label list does not hold. */
export const UNKNOWN_LABEL = "Unknown label";

/** Nouns counted in the interface ("20 sites"); formatCount adds the plural. */
export const SP_NOUN = { site: "site", link: "link", grant: "grant" } as const;
