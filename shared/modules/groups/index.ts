// The Groups and Teams module (D-015): Microsoft 365 groups and their teams, with owners, members,
// guests, visibility and last activity.
import { z } from "zod";
import type { ModuleDef } from "../../moduleDef";
import { groupBundleSchema, type GroupBundle } from "./model";
import { rowsForBundle } from "./rows";
import { RULES, RULES_VERSION } from "./rules";
import { GROUP_VIEWS } from "./views";
import { GROUP_LABEL, GROUP_NOUN, GROUPS_TITLE } from "./words";

export const groups: ModuleDef<GroupBundle> = {
  id: "groups",
  title: GROUPS_TITLE,
  itemNoun: GROUP_NOUN,
  itemLabel: GROUP_LABEL,
  views: GROUP_VIEWS,
  itemView: "groups" satisfies keyof typeof GROUP_VIEWS,
  rules: RULES,
  rulesVersion: RULES_VERSION,
  bundleSchema: groupBundleSchema,
  // Owners, members or activity that could not be read make a group "partly read" (D-005): unknown, not "none".
  item: (b) => ({ id: b.group.id, title: b.group.name, readability: b.group.ownersKnown && b.group.membersKnown && b.group.activityKnown ? "full" : "partial", priority: 0 }),
  rowsFor: rowsForBundle,
  sections: () => [],
  // The module reads every group in one pass; nothing to name for a partial scan.
  selectionSchema: z.array(z.string()).max(0),
};
