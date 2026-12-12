// OneDrive module views. Keys are local; the registry addresses them as `onedrive/<key>`.
import { col, RISK_COLUMN, SCANNED_KEY, type ColumnDef, type ViewDef } from "../../viewDefs";
import { GUEST_VIEWS } from "../guests/views";
import { SP_VIEWS } from "../sharepoint/views";
import { ONEDRIVE_NOUN, ONEDRIVE_TITLE, ONEDRIVES_TITLE } from "./words";

/** The scan time column, labelled as in the Guests view: both read the whole tenant in one pass. */
const SCANNED_COLUMN: ColumnDef = GUEST_VIEWS.guests.columns.find((c) => c.key === SCANNED_KEY)!;

/** Last activity from a usage report, keyed and labelled as in the SharePoint Storage view. */
export const LAST_ACTIVITY_COLUMN: ColumnDef = SP_VIEWS.storage.columns.find((c) => c.format === "date")!;

export const ONEDRIVE_VIEWS = {
  onedrives: {
    title: ONEDRIVES_TITLE,
    intro: "Every OneDrive in the usage report (180 days): owner and the owner's account, address, last activity, files and storage.",
    noun: ONEDRIVE_NOUN,
    columns: [
      RISK_COLUMN, col("owner", "Owner", "text", true), col("ownerUpn", "Sign-in name"), col("ownerAccount", "Owner account"), col("ownerType", "Owner type"),
      col("url", ONEDRIVE_TITLE), LAST_ACTIVITY_COLUMN, col("files", "Files", "number"), col("activeFiles", "Active files", "number"),
      col("used", "Storage used", "bytes"), col("allocated", "Storage allocated", "bytes"), col("deleted", "Is deleted"),
      SCANNED_COLUMN,
    ],
  },
} satisfies Record<string, ViewDef>;

export type OneDriveViewKey = keyof typeof ONEDRIVE_VIEWS;
