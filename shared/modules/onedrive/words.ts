// OneDrive module wording, shown by the server (rows, CSV, run notes) and the dashboard. "Not
// available" is the Guests module's, and the account and user type words are the Licenses module's:
// every module reads an Entra ID account and an unknown value the same way.
export { NOT_AVAILABLE } from "../guests/words";
export { ACCOUNT_WORD, USER_TYPE_WORD } from "../licenses/words";
export { YES_NO_WORD } from "../sharepoint/words";

/** Shown in place of an owner, a sign-in name or an address the report setting hides. */
export const CONCEALED = "Concealed by the report setting";

/** An owner the usage report names who is not in the directory: deleted, or renamed since. */
export const NOT_IN_DIRECTORY = "Not in the directory";

/** The module's title; one item is one OneDrive, and the view counts "OneDrives". */
export const ONEDRIVE_TITLE = "OneDrive";
export const ONEDRIVE_NOUN = ONEDRIVE_TITLE;
export const ONEDRIVES_TITLE = `${ONEDRIVE_TITLE}s`;
