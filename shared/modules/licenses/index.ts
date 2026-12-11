// The Licenses module (Entra ID, D-015): subscribed products and the users who hold a license.
import { z } from "zod";
import type { ModuleDef } from "../../moduleDef";
import { licenseBundleSchema, type LicenseBundle } from "./model";
import { rowsForBundle } from "./rows";
import { RULES, RULES_VERSION } from "./rules";
import { LIC_VIEWS } from "./views";

const facts = (b: LicenseBundle) =>
  b.kind === "product"
    ? { id: b.product.id, title: b.product.title }
    : { id: b.user.id, title: b.user.name };

export const licenses: ModuleDef<LicenseBundle> = {
  id: "licenses",
  title: "Licenses",
  // One stored item is a product or a user: "65 records".
  itemNoun: "record",
  itemLabel: "Product or user",
  views: LIC_VIEWS,
  itemView: "users" satisfies keyof typeof LIC_VIEWS,
  rules: RULES,
  rulesVersion: RULES_VERSION,
  bundleSchema: licenseBundleSchema,
  // Activity or sign-in that could not be read makes a user "partly read" (D-005): unknown, not "none".
  item: (b) => ({ ...facts(b), readability: b.kind === "user" && !(b.user.activityKnown && b.user.signInKnown) ? "partial" : "full", priority: 0 }),
  rowsFor: rowsForBundle,
  sections: () => [],
  // The module reads every product and user in one pass; nothing to name for a partial scan.
  selectionSchema: z.array(z.string()).max(0),
};
