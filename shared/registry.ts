// The module registry (total over ModuleId) and what follows from it: every view id, the
// findings view for all modules, the rules fingerprint and the collect request.
import { z } from "zod";
import type { RiskRule } from "./findings";
import type { ModuleDef } from "./moduleDef";
import { MODULE_IDS, type ModuleId } from "./model";
import { groups } from "./modules/groups";
import { guests } from "./modules/guests";
import { licenses } from "./modules/licenses";
import { onedrive } from "./modules/onedrive";
import { sharepoint } from "./modules/sharepoint";
import { teams } from "./modules/teams";
import { tenant } from "./modules/tenant";
import { col, GROUP_ROWS_KEY, MODULE_KEY, RISK_COLUMN, RISK_KEY, type ColumnDef, type ViewDef } from "./viewDefs";
import { NOUN } from "./words";

export const MODULES: Record<ModuleId, ModuleDef<never>> = { sharepoint, licenses, guests, groups, onedrive, teams, tenant } as Record<ModuleId, ModuleDef<never>>;

/** A module's own definition with its bundle type unknown: the common code passes bundles through. */
export const moduleDef = (id: ModuleId): ModuleDef<unknown> => MODULES[id] as unknown as ModuleDef<unknown>;

/** The one view that lists findings of every module. */
export const FINDINGS_VIEW = "findings";

/** A view id: "findings", or `<module>/<view key>`. */
export type ViewId = string;

export const viewId = (module: ModuleId, key: string): ViewId => `${module}/${key}`;

/** The findings view's column with the rule's title. */
export const FINDING_KEY = "finding";

/** The findings view's columns: a module column only when there is more than one module. */
function findingsColumns(ids: readonly ModuleId[]): ColumnDef[] {
  const item = ids.length === 1 ? MODULES[ids[0]!].itemLabel : "Object";
  const module = ids.length > 1 ? [col(MODULE_KEY, "Module", "module")] : [];
  return [RISK_COLUMN, col(FINDING_KEY, "Finding", "text", true), ...module, col("item", item), col("target", "Where"), col("count", "Count", "number")];
}

/** What one findings group counts: the module's item when there is one module, else "object". */
const groupNoun = (ids: readonly ModuleId[]): string => (ids.length === 1 ? MODULES[ids[0]!].itemNoun : NOUN.object);

const FINDINGS_DEF: ViewDef = {
  title: "Findings",
  intro: "Every finding in this run, one row per object, highest risk first. Expand a row to see where each finding is.",
  noun: NOUN.finding,
  columns: findingsColumns(MODULE_IDS),
  group: { title: "item", tag: [FINDING_KEY], tagLabel: "Findings", noun: groupNoun(MODULE_IDS) },
};

/** The one view that lists, for every module, what changed against the earlier run. */
export const CHANGES_VIEW = "changes";
/** The changes view's column with the change word (New, Closed, Not checked). */
export const CHANGE_KEY = "change";
/** When a finding was first seen: the start of the earliest run in an unbroken line of runs that had it. */
export const FIRST_SEEN_KEY = "firstSeen";

const CHANGES_DEF: ViewDef = {
  title: "Changes",
  intro: "Findings that are new, closed or not checked since the earlier run of this tenant. Expand a row to see each one.",
  noun: NOUN.change,
  columns: [col(CHANGE_KEY, "Change"), ...findingsColumns(MODULE_IDS), col(FIRST_SEEN_KEY, "First seen", "date")],
  group: { title: "item", tag: [CHANGE_KEY, FINDING_KEY], tagLabel: "Changes", noun: groupNoun(MODULE_IDS) },
};

/** The views that list every module: their ids have no module part. */
export const COMMON_VIEWS: readonly ViewId[] = [FINDINGS_VIEW, CHANGES_VIEW];

/** Every view, in navigation order: findings and changes first, then each module's views. */
export const VIEW_DEFS: Record<ViewId, ViewDef> = Object.fromEntries([
  [FINDINGS_VIEW, FINDINGS_DEF],
  [CHANGES_VIEW, CHANGES_DEF],
  ...MODULE_IDS.flatMap((m) => Object.entries(MODULES[m].views).map(([k, d]) => [viewId(m, k), d] as const)),
]);

export const VIEW_IDS = Object.keys(VIEW_DEFS) as [ViewId, ...ViewId[]];

/** The module a view belongs to, or null for the findings view. */
export function viewModule(view: ViewId): ModuleId | null {
  const m = view.split("/")[0] as ModuleId;
  return !COMMON_VIEWS.includes(view) && (MODULE_IDS as readonly string[]).includes(m) ? m : null;
}

/** True when `key` is a column of the view: the server sorts only by these (an allow-list). */
export function isColumn(view: ViewId, key: string): boolean {
  return VIEW_DEFS[view]?.columns.some((c) => c.key === key) ?? false;
}

/** True when `key` sorts a grouped view's group rows: risk, the item's name or its number of rows. */
export function isGroupSort(view: ViewId, key: string): boolean {
  const g = VIEW_DEFS[view]?.group;
  return g !== undefined && [RISK_KEY, g.title, GROUP_ROWS_KEY].includes(key);
}

export function ruleFor(module: ModuleId, kind: string): RiskRule | undefined {
  return (MODULES[module].rules as Record<string, RiskRule>)[kind];
}

/** All modules' rules in one fingerprint: a run's rows are built again when it changes. */
export const RULES_VERSION = MODULE_IDS.map((m) => `${m}=${MODULES[m].rulesVersion}`).join(";");

/** Start a run: the modules to read (default: every module that is on), and items named per
 *  module for a scan of only those. */
export const collectRequestSchema = z.object({
  modules: z.array(z.enum(MODULE_IDS)).min(1).optional(),
  selected: z.object(Object.fromEntries(MODULE_IDS.map((m) => [m, MODULES[m].selectionSchema.optional()])) as Record<ModuleId, z.ZodOptional<z.ZodType<string[]>>>).strict().optional(),
});
export type CollectRequest = z.infer<typeof collectRequestSchema>;
