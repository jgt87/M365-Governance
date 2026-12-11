// SharePoint module: sites, sharing links, broad access and file labels (D-003).
import { z } from "zod";
import type { ModuleDef } from "../../moduleDef";
import { tenantExposure } from "./exposure";
import { MAX_SELECTED_SITES, siteBundleSchema, siteUrlSchema, type Site, type SiteBundle } from "./model";
import { rowsForBundle } from "./rows";
import { RULES, RULES_VERSION } from "./rules";
import { siteSections } from "./sections";
import { tenantStorage } from "./storage";
import { SP_VIEWS } from "./views";
import { SP_NOUN } from "./words";

/** Scan order for sites not scanned yet: report risk first (D-007). */
export function scanPriority(site: Site): number {
  const r = site.reportLinks;
  const links = r ? r.anonymous * 1000 + r.guest * 100 + r.organization * 10 : 0;
  return links + (site.label ? 0 : 1);
}

export const sharepoint: ModuleDef<SiteBundle> = {
  id: "sharepoint",
  title: "SharePoint",
  itemNoun: SP_NOUN.site,
  itemLabel: "Site",
  views: SP_VIEWS,
  itemView: "sites" satisfies keyof typeof SP_VIEWS,
  rules: RULES,
  rulesVersion: RULES_VERSION,
  bundleSchema: siteBundleSchema,
  item: (b) => ({ id: b.site.id, title: b.site.title, readability: b.site.readability, priority: scanPriority(b.site) }),
  rowsFor: rowsForBundle,
  sections: siteSections,
  selectionSchema: z.array(siteUrlSchema).min(1).max(MAX_SELECTED_SITES),
  summaries: { sites: tenantExposure, storage: tenantStorage },
};
