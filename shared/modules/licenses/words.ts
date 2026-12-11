// Licenses module wording, shown by the server (rows, CSV) and the dashboard.
import { READABILITY_WORD } from "../../words";
import { YES_NO_WORD } from "../sharepoint/words";
import type { MailboxState, ProductState } from "./model";

export const STATE_WORD: Record<ProductState, string> = {
  Enabled: "Active",
  Warning: "Expiring (grace period)",
  Suspended: "Suspended",
  Deleted: "Deleted",
  LockedOut: "Locked out",
};

export const ACCOUNT_WORD = { on: "Enabled", off: "Disabled" } as const;
export const USER_TYPE_WORD = { member: "Member", guest: "Guest" } as const;

/** Shown where a value needs a permission or a license the tenant does not give the tool. */
export const NOT_AVAILABLE = "Not available";

/** An end date that was read and is empty (D-024): often not synced from Active Directory. */
export const NOT_SET = "Not set";

/** Where the account comes from (onPremisesSyncEnabled). */
export const SOURCE_WORD = { ad: "Active Directory", cloud: "Cloud only" } as const;

/**
 * What a fact that only PowerShell gives shows when no session is connected (D-026): a status,
 * never a finding. Every module's PowerShell facts use it (the tenant module re-exports it). The
 * same words as PS_NOT_CONNECTED in server/powershell/types.ts, which the UI cannot import; a test
 * holds them equal.
 */
export const PS_NOT_CONNECTED = "Not readable: PowerShell not connected";

/** The "Shared mailbox" cell (D-026): read by PowerShell, no session, or a failed read. */
export const MAILBOX_WORD: Record<MailboxState, string> = {
  yes: YES_NO_WORD.yes,
  no: YES_NO_WORD.no,
  notConnected: PS_NOT_CONNECTED,
  notReadable: READABILITY_WORD.none,
};

/** Nouns counted in the interface ("12 users"); formatCount adds the plural. */
export const LIC_NOUN = { product: "product", user: "user" } as const;
