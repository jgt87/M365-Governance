// Licenses module views. Keys are local; the registry addresses them as `licenses/<key>`.
import { col, RISK_COLUMN, SCANNED_KEY, type ViewDef } from "../../viewDefs";
import { LIC_NOUN } from "./words";

export const LIC_VIEWS = {
  products: {
    title: "Products",
    intro: "Every subscribed product: licenses bought, assigned and unused, and the subscription state.",
    noun: LIC_NOUN.product,
    columns: [
      RISK_COLUMN, col("name", "Product", "text", true), col("code", "Code"), col("status", "State"), col("bought", "Bought", "number"),
      col("assigned", "Assigned", "number"), col("unused", "Unused", "number"), col("appliesTo", "For"),
    ],
  },
  users: {
    title: "Licensed users",
    intro: "Every user with a license: account state, products, when they last used a service or signed in, the end date when Entra ID has one, and whether the account is a shared mailbox (read with Exchange Online PowerShell).",
    noun: LIC_NOUN.user,
    columns: [
      RISK_COLUMN, col("name", "User", "text", true), col("upn", "Sign-in name"), col("account", "Account"), col("type", "Type"),
      col("products", "Products"), col("lastActivity", "Last used", "date"), col("lastSignIn", "Last sign-in", "date"),
      col("leaveDate", "Leaves on", "date"), col("source", "Source"), col("mailbox", "Shared mailbox"),
      col(SCANNED_KEY, "Read at", "scan"),
    ],
  },
} satisfies Record<string, ViewDef>;

export type LicViewKey = keyof typeof LIC_VIEWS;
