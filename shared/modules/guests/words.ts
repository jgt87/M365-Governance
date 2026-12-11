// Guests module wording, shown by the server (rows, CSV) and the dashboard. Account words and
// "Not available" are the Licenses module's: both modules read Entra ID accounts.
import type { InviteState } from "./model";

export { ACCOUNT_WORD, NOT_AVAILABLE } from "../licenses/words";

export const INVITE_WORD: Record<InviteState, string> = { Accepted: "Accepted", PendingAcceptance: "Not accepted" };

/** A guest that Graph gives no invite state for: added in another way than by invite. */
export const NO_INVITE = "No invite";

/** Between group names in one cell. */
export const NAME_JOIN = ", ";

/** Nouns counted in the interface ("12 guests"); formatCount adds the plural. */
export const GUEST_NOUN = "guest";

/** The module's title and its one view's title. */
export const GUESTS_TITLE = "Guests";

/** One guest, as a column label: the Licenses module's word for the guest user type. */
export { USER_TYPE_WORD } from "../licenses/words";
