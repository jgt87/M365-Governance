// The Teams policies module (operator "1a", 2026-12-12; D-012 order): the tenant's Teams settings
// against a recommended baseline, a finding per gap. One item: the tenant. Every setting comes from
// PowerShell (D-026); off by default, as every module but SharePoint.
import { z } from "zod";
import type { Readability } from "../../model";
import type { ModuleDef } from "../../moduleDef";
import { TEAMS_SOURCES, teamsBundleSchema, type TeamsBundle } from "./model";
import { rowsForBundle } from "./rows";
import { RULES, RULES_VERSION } from "./rules";
import { TEAMS_VIEWS } from "./views";
import { TEAMS_LABEL, TEAMS_NOUN, TEAMS_TITLE } from "./words";

/** A PowerShell error in every source: none; in some: partial. No session is a status (D-026), not a read failure. */
function readabilityOf(b: TeamsBundle): Readability {
  const failed = TEAMS_SOURCES.filter((s) => b.teams[s].state === "notReadable").length;
  if (failed === 0) return "full";
  return failed === TEAMS_SOURCES.length ? "none" : "partial";
}

export const teams: ModuleDef<TeamsBundle> = {
  id: "teams",
  title: TEAMS_TITLE,
  itemNoun: TEAMS_NOUN,
  itemLabel: TEAMS_LABEL,
  views: TEAMS_VIEWS,
  itemView: "policies" satisfies keyof typeof TEAMS_VIEWS,
  rules: RULES,
  rulesVersion: RULES_VERSION,
  bundleSchema: teamsBundleSchema,
  item: (b) => ({ id: b.teams.id, title: b.teams.title, readability: readabilityOf(b), priority: 0 }),
  rowsFor: (b) => rowsForBundle(b),
  sections: () => [],
  // One item, read in one pass; nothing to name for a partial scan.
  selectionSchema: z.array(z.string()).max(0),
};
