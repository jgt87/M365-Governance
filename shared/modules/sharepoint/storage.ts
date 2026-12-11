// SharePoint storage per site (todo, Governance step 9). Storage used and last activity come from
// the site usage report, which every site has, also a site the account cannot read (D-005); a site
// the report gives no storage for shows "Not available", never 0. The run reads no archive state:
// the usage report has none. The cost needs the operator's price per GB (shared/storagePrice.ts),
// which can change after a run, so rows hold no cost: the dashboard works it out from the summary.
// Pure, no I/O.
import { formatBytes, formatCount, formatNumber } from "../../format";
import type { RiskLevel } from "../../model";
import type { SortValue } from "../../rows";
import { costOf, formatCost, type StoragePrice } from "../../storagePrice";
import type { Site } from "./model";
import { inactiveState, LIMITS, RULES } from "./rules";
import { INACTIVE_WORD, SP_NOUN, STORAGE_NOT_AVAILABLE } from "./words";

/** The Storage view's cell keys (the Sites view uses the same key for storage). */
export const STORAGE_KEY = "storage";
export const INACTIVE_KEY = "inactive";

/** The Storage view's cells for one site. */
export function storageCells(site: Site, now: number): Record<string, SortValue> {
  return {
    site: site.title,
    [STORAGE_KEY]: site.storageBytes ?? STORAGE_NOT_AVAILABLE,
    lastActivity: site.lastActivity,
    [INACTIVE_KEY]: INACTIVE_WORD[inactiveState(site.lastActivity, now)],
  };
}

/** The Storage row's level: the "Inactive site" finding's, so the default sort puts them first. */
export const storageLevel = (site: Site, now: number): RiskLevel | null => (inactiveState(site.lastActivity, now) === "yes" ? RULES.inactive.level : null);

export interface TenantStorage {
  sites: number;
  /** Storage of the sites the report gives it for. */
  bytes: number;
  /** Sites without a storage value. */
  unknown: number;
  inactive: number;
  /** Storage of the inactive sites the report gives it for. */
  inactiveBytes: number;
}

/** The tenant's storage from the Storage view's rows (their cells), so the server needs no bundle. */
export function tenantStorage(rows: Record<string, SortValue>[]): TenantStorage {
  const out: TenantStorage = { sites: rows.length, bytes: 0, unknown: 0, inactive: 0, inactiveBytes: 0 };
  for (const c of rows) {
    const bytes = typeof c[STORAGE_KEY] === "number" ? c[STORAGE_KEY] : null;
    const inactive = c[INACTIVE_KEY] === INACTIVE_WORD.yes;
    if (bytes === null) out.unknown += 1;
    out.bytes += bytes ?? 0;
    if (inactive) out.inactive += 1;
    if (inactive) out.inactiveBytes += bytes ?? 0;
  }
  return out;
}

/** Shown in place of a cost when the operator has set no price. */
export const NO_PRICE_TEXT = "Set a price per GB in Settings to see an estimate";

function totalText(t: TenantStorage): string {
  const total = formatBytes(t.bytes);
  return t.unknown > 0 ? `${total}; ${formatCount(t.unknown, SP_NOUN.site)} ${STORAGE_NOT_AVAILABLE.toLowerCase()}` : total;
}

function costText(t: TenantStorage, price: StoragePrice | null): string {
  if (!price) return NO_PRICE_TEXT;
  const known = t.unknown > 0 ? ", sites with storage known" : "";
  return `${formatCost(costOf(t.bytes, price), price)} per month${known}; inactive sites ${formatCost(costOf(t.inactiveBytes, price), price)}`;
}

/** The storage summary as label and text pairs; `price` null: no price set, so no cost. */
export function tenantStorageFacts(t: TenantStorage, price: StoragePrice | null): [string, string][] {
  return [
    ["Total storage", totalText(t)],
    [`Inactive sites (no activity for ${formatNumber(LIMITS.inactiveDays)} days)`, `${formatCount(t.inactive, SP_NOUN.site)}, ${formatBytes(t.inactiveBytes)}`],
    ["Estimated cost", costText(t, price)],
  ];
}
