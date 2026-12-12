// The OneDrive module: every OneDrive in the OneDrive usage report, with its owner's account.
import { z } from "zod";
import type { ModuleDef } from "../../moduleDef";
import { oneDriveBundleSchema, type OneDriveBundle } from "./model";
import { oneDriveTitle, rowsForBundle } from "./rows";
import { RULES, RULES_VERSION } from "./rules";
import { ONEDRIVE_VIEWS } from "./views";
import { ONEDRIVE_NOUN, ONEDRIVE_TITLE } from "./words";

export const onedrive: ModuleDef<OneDriveBundle> = {
  id: "onedrive",
  title: ONEDRIVE_TITLE,
  itemNoun: ONEDRIVE_NOUN,
  itemLabel: ONEDRIVE_TITLE,
  views: ONEDRIVE_VIEWS,
  itemView: "onedrives" satisfies keyof typeof ONEDRIVE_VIEWS,
  rules: RULES,
  rulesVersion: RULES_VERSION,
  bundleSchema: oneDriveBundleSchema,
  // An owner the directory could not be asked about makes a OneDrive "partly read" (D-005): unknown, not "fine".
  item: (b) => ({ id: b.onedrive.id, title: oneDriveTitle(b.onedrive), readability: b.onedrive.lookup === "matched" || b.onedrive.lookup === "notFound" ? "full" : "partial", priority: 0 }),
  rowsFor: rowsForBundle,
  sections: () => [],
  // The module reads every OneDrive in one pass; nothing to name for a partial scan.
  selectionSchema: z.array(z.string()).max(0),
};
