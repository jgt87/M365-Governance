// Groups module wording, shown by the server (rows, CSV) and the dashboard. "Not available" and the
// name join are the Guests module's: unknown must read the same in every module.
import { VISIBILITIES, type Visibility } from "./model";

export { NAME_JOIN, NOT_AVAILABLE } from "../guests/words";

/** Graph's visibility names, which read as words, but for the hidden membership. */
export const VISIBILITY_WORD: Record<Visibility, string> = { ...(Object.fromEntries(VISIBILITIES.map((v) => [v, v])) as Record<Visibility, string>), HiddenMembership: "Hidden membership" };

/** What the group is: a Microsoft 365 group, or a group with a team. */
export const KIND_WORD = { team: "Team", group: "Group" } as const;

/** Nouns counted in the interface ("12 groups"); formatCount adds the plural. */
export const GROUP_NOUN = "group";

/** The module's title. */
export const GROUPS_TITLE = "Groups and Teams";

/** The one view's title and its item column. */
export const GROUPS_VIEW_TITLE = "Groups";
export const GROUP_LABEL = "Group";
