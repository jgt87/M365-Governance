// What a module gives the common parts (run store, API, dashboard): its views, its rules, and
// how to read one stored item. A module is one folder under shared/modules/ plus an entry in
// shared/modules.ts; nothing else in the common code names a module.
import type { z } from "zod";
import type { Finding, RiskRule } from "./findings";
import type { ItemSection } from "./itemSections";
import type { ModuleId, Readability } from "./model";
import type { Row } from "./rows";
import type { ViewDef } from "./viewDefs";

/** The common facts of a stored item (site, team, mailbox …). */
export interface ItemFacts {
  id: string;
  title: string;
  readability: Readability;
  /** Scan order for items not scanned yet: higher first (D-007). */
  priority: number;
}

export interface ModuleDef<B = unknown> {
  id: ModuleId;
  /** Shown in the navigation and the coverage banner: "SharePoint". */
  title: string;
  /** What one item is, singular, lower case: "site". */
  itemNoun: string;
  /** Column title for the item in the findings view: "Site". */
  itemLabel: string;
  views: Record<string, ViewDef>;
  /** The view with one row per item (SharePoint: "sites"): the run store adds the scan time to its
   *  rows (SCANNED_KEY, SCANNED_EARLIER_KEY), so its columns may show them. */
  itemView: string;
  rules: Record<string, RiskRule>;
  rulesVersion: string;
  /** Checks a stored bundle when it is read back (code rules: persistence). */
  bundleSchema: z.ZodType<B>;
  item(bundle: B): ItemFacts;
  /** The bundle's rows in the module's own views (not the findings view), and its findings. */
  rowsFor(bundle: B, now: number): { findings: Finding[]; rows: Record<string, Row[]> };
  /** Extra groups for one item, shown in the item panel and the item report; [] for none. */
  sections(bundle: B): ItemSection[];
  /** The items an operator may name for a scan of only those (SharePoint: site addresses). */
  selectionSchema: z.ZodType<string[]>;
  /** A summary over every row of a view, by view key (SharePoint sites: the tenant exposure score).
   *  The server gives it the cells of all the view's rows; none: the view has no summary. */
  summaries?: Record<string, (cells: Row["cells"][]) => unknown>;
}
