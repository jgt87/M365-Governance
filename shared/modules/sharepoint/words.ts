// SharePoint module wording, shown by the server (rows, CSV) and the dashboard.
import type { BroadPrincipal, LinkScope } from "./model";

export const SCOPE_WORD: Record<LinkScope, string> = { anonymous: "Anyone", organization: "Organisation", users: "Specific people" };

export const PRINCIPAL_WORD: Record<BroadPrincipal, string> = {
  everyone: "Everyone",
  everyoneExceptExternal: "Everyone except external users",
  largeGroup: "Large group",
};

/** The name shown for a sensitivity label id that the label list does not hold. */
export const UNKNOWN_LABEL = "Unknown label";

/** Nouns counted in the interface ("20 sites"); formatCount adds the plural. */
export const SP_NOUN = { site: "site", link: "link", grant: "grant" } as const;
