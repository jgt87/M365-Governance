// The Guests module (Entra ID, D-015): guest users, their invite state, last sign-in and groups.
import { z } from "zod";
import type { ModuleDef } from "../../moduleDef";
import { guestBundleSchema, type GuestBundle } from "./model";
import { rowsForBundle } from "./rows";
import { RULES, RULES_VERSION } from "./rules";
import { GUEST_VIEWS } from "./views";
import { GUEST_NOUN, GUESTS_TITLE, USER_TYPE_WORD } from "./words";

export const guests: ModuleDef<GuestBundle> = {
  id: "guests",
  title: GUESTS_TITLE,
  itemNoun: GUEST_NOUN,
  itemLabel: USER_TYPE_WORD.guest,
  views: GUEST_VIEWS,
  itemView: "guests" satisfies keyof typeof GUEST_VIEWS,
  rules: RULES,
  rulesVersion: RULES_VERSION,
  bundleSchema: guestBundleSchema,
  // Sign-in or groups that could not be read make a guest "partly read" (D-005): unknown, not "none".
  item: (b) => ({ id: b.guest.id, title: b.guest.name, readability: b.guest.signInKnown && b.guest.groupsKnown ? "full" : "partial", priority: 0 }),
  rowsFor: rowsForBundle,
  sections: () => [],
  // The module reads every guest in one pass; nothing to name for a partial scan.
  selectionSchema: z.array(z.string()).max(0),
};
