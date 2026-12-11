// The Tenant settings module (D-015, todo step 8): the SharePoint and OneDrive tenant settings
// against a recommended baseline, a finding per gap. One item: the tenant.
import { z } from "zod";
import type { Readability } from "../../model";
import type { ModuleDef } from "../../moduleDef";
import { tenantBundleSchema, type TenantBundle } from "./model";
import { rowsForBundle } from "./rows";
import { RULES, RULES_VERSION } from "./rules";
import { TENANT_VIEWS } from "./views";
import { TENANT_LABEL, TENANT_NOUN, TENANT_TITLE } from "./words";

function readabilityOf(b: TenantBundle): Readability {
  if (!b.tenant.readable) return "none";
  return b.tenant.ps?.state === "notReadable" ? "partial" : "full";
}

export const tenant: ModuleDef<TenantBundle> = {
  id: "tenant",
  title: TENANT_TITLE,
  itemNoun: TENANT_NOUN,
  itemLabel: TENANT_LABEL,
  views: TENANT_VIEWS,
  itemView: "settings" satisfies keyof typeof TENANT_VIEWS,
  rules: RULES,
  rulesVersion: RULES_VERSION,
  bundleSchema: tenantBundleSchema,
  // Settings Graph refused are "not readable" (D-005): unknown, never "no findings". A PowerShell
  // error leaves the item partly read; no session is a status of those settings (D-026).
  item: (b) => ({ id: b.tenant.id, title: b.tenant.title, readability: readabilityOf(b), priority: 0 }),
  rowsFor: (b) => rowsForBundle(b),
  sections: () => [],
  // One item, read in one request; nothing to name for a partial scan.
  selectionSchema: z.array(z.string()).max(0),
};
