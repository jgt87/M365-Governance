// Groups module views. Keys are local; the registry addresses them as `groups/<key>`.
import { col, RISK_COLUMN, SCANNED_KEY, type ColumnDef, type ViewDef } from "../../viewDefs";
import { GUEST_VIEWS } from "../guests/views";
import { GROUP_LABEL, GROUP_NOUN, GROUPS_VIEW_TITLE } from "./words";

/** The scan time column, labelled as in the Guests view: both read the whole tenant in one pass. */
const SCANNED_COLUMN: ColumnDef = GUEST_VIEWS.guests.columns.find((c) => c.key === SCANNED_KEY)!;

export const GROUP_VIEWS = {
  groups: {
    title: GROUPS_VIEW_TITLE,
    intro: "Every Microsoft 365 group and its team: owners, members and guests, visibility, when it was created and the last activity from the usage reports.",
    noun: GROUP_NOUN,
    columns: [
      RISK_COLUMN, col("group", GROUP_LABEL, "text", true), col("mail", "E-mail"), col("groupKind", "Kind"), col("visibility", "Visibility"),
      col("ownerCount", "Owner count", "number"), col("ownerNames", "Owned by"), col("memberCount", "Member count", "number"),
      col("guestCount", "Guest count", "number"), col("guestNames", "Guest members"),
      col("lastActive", "Last active", "date"), col("created", "Created", "date"),
      SCANNED_COLUMN,
    ],
  },
} satisfies Record<string, ViewDef>;

export type GroupViewKey = keyof typeof GROUP_VIEWS;
