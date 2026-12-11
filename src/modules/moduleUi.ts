// What a module gives the dashboard: icons for its views, and how its item panel shows one
// stored item. The common parts (navigation, tables, item panel, findings) take it from here.
import type { ComponentType } from "react";
import type { IconName } from "../lib/icons";

export interface ItemProps<B> {
  bundle: B;
  scannedAt: string | null;
}

export interface ModuleUi<B = unknown> {
  /** The icon of the module's navigation section. */
  icon: IconName;
  /** What a run reads with the module on, one sentence: shown beside its switch in Settings, Modules. */
  about: string;
  /** An icon for each of the module's views, by view key. */
  viewIcons: Record<string, IconName>;
  /** The navigation section that holds the module, when not one of its own (title and icon of the
   *  module): modules for the whole tenant share "Microsoft 365". Modules of one section are
   *  consecutive in MODULE_IDS. */
  section?: { title: string; icon: IconName };
  /** The subsection each view sits under in the module's navigation section, by view key; views of
   *  one subsection are consecutive in the module's view order. None: no subsections. */
  viewSections?: Record<string, string>;
  /** The stored item, checked with the module's schema. */
  parse(bundle: unknown): B;
  title(b: B): string;
  Details: ComponentType<ItemProps<B>>;
  /** What to name in a scan of only this item, when the module can scan one item. */
  rescan?(b: B): string[];
  /** The rescan button's text: "Scan this site again". */
  rescanLabel?: string;
  /** The item report link's text ("Download site report"); none: the module offers no report. */
  reportLabel?: string;
  /** A summary shown above a view's table, by view key (Sites: the tenant exposure score). It reads
   *  the server's summary of that view (ModuleDef.summaries) itself. */
  viewSummary?: Record<string, ComponentType<{ runId: string }>>;
}
