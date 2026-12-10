// UI wording, one home per feature, keyed by what it names.
import type { LinkScope, Readability, BroadPrincipal } from "../../shared/model";
import type { RiskLevel } from "../../shared/riskModel";
import type { IconName } from "./icons";

export const RISK_WORD: Record<RiskLevel, string> = { high: "High", medium: "Medium", low: "Low" };
export const RISK_ICON: Record<RiskLevel, IconName> = { high: "shield-alert", medium: "triangle-alert", low: "circle-minus" };

export const SCOPE_WORD: Record<LinkScope, string> = { anonymous: "Anyone", organization: "Organisation", users: "Specific people" };

export const READABILITY_WORD: Record<Readability, string> = { full: "Read", partial: "Partly read", none: "Not readable" };

export const PRINCIPAL_WORD: Record<BroadPrincipal, string> = {
  everyone: "Everyone",
  everyoneExceptExternal: "Everyone except external users",
  largeGroup: "Large group",
};

export const VIEWS = [
  { id: "findings", label: "Findings", icon: "shield-alert" },
  { id: "sites", label: "Sites", icon: "folder" },
  { id: "links", label: "Sharing links", icon: "link" },
  { id: "access", label: "Broad access", icon: "users" },
  { id: "labels", label: "File labels", icon: "tag" },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];
export type ViewId = (typeof VIEWS)[number]["id"];

export const NO_VALUE = "—";

/** Nouns counted in the interface ("20 sites"); formatCount adds the plural. */
export const NOUN = { site: "site", finding: "finding", link: "link", grant: "grant", readError: "read error" } as const;
