// Licenses module wording, shown by the server (rows, CSV) and the dashboard.
import type { ProductState } from "./model";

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

/** Nouns counted in the interface ("12 users"); formatCount adds the plural. */
export const LIC_NOUN = { product: "product", user: "user" } as const;
