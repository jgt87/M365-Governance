// Guests module views. Keys are local; the registry addresses them as `guests/<key>`.
import { col, RISK_COLUMN, SCANNED_KEY, type ViewDef } from "../../viewDefs";
import { GUEST_NOUN, GUESTS_TITLE, USER_TYPE_WORD } from "./words";

export const GUEST_VIEWS = {
  guests: {
    title: GUESTS_TITLE,
    intro: "Every guest user: invite state, when the guest was added, the last sign-in when Entra ID gives it, and the groups the guest is a member of.",
    noun: GUEST_NOUN,
    columns: [
      RISK_COLUMN, col("name", USER_TYPE_WORD.guest, "text", true), col("mail", "E-mail"), col("domain", "Domain"), col("account", "Account"),
      col("invite", "Invite"), col("created", "Added", "date"), col("lastSignIn", "Last sign-in", "date"),
      col("groupCount", "Groups", "number"), col("groupNames", "Member of"),
      col(SCANNED_KEY, "Read at", "scan"),
    ],
  },
} satisfies Record<string, ViewDef>;

export type GuestViewKey = keyof typeof GUEST_VIEWS;
