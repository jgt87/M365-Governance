// The dashboard's module registry, total over ModuleId, and the navigation that follows from it.
import { MODULE_IDS, type ModuleId } from "../../shared/model";
import { FINDINGS_VIEW, MODULES, VIEW_DEFS, viewId, type ViewId } from "../../shared/registry";
import type { IconName } from "../lib/icons";
import type { ModuleUi } from "./moduleUi";
import { sharepointUi } from "./sharepoint/SiteDetails";

export const MODULE_UI = { sharepoint: sharepointUi } satisfies Record<ModuleId, unknown>;

/** A module's dashboard part with its item type unknown: the common code passes items through. */
export const moduleUi = (id: ModuleId): ModuleUi<unknown> => MODULE_UI[id] as unknown as ModuleUi<unknown>;

export interface NavView {
  id: ViewId;
  label: string;
  icon: IconName;
  /** The navigation section: the module title; undefined for the findings view, above all sections. */
  section?: string;
  /** The section's icon: the module's icon. */
  sectionIcon?: IconName;
  /** The subsection inside the module's section, from its viewSections. */
  subsection?: string;
}

/** The navigation: the findings view, then a section per module with its views, named by the view's title. */
export const VIEWS: NavView[] = [
  { id: FINDINGS_VIEW, label: VIEW_DEFS[FINDINGS_VIEW]!.title, icon: "shield-alert" },
  ...MODULE_IDS.flatMap((m) =>
    Object.keys(MODULES[m].views).map((k) => ({
      id: viewId(m, k),
      label: VIEW_DEFS[viewId(m, k)]!.title,
      icon: MODULE_UI[m].viewIcons[k] ?? "folder",
      section: MODULES[m].title,
      sectionIcon: MODULE_UI[m].icon,
      subsection: MODULE_UI[m].viewSections?.[k],
    })),
  ),
];
