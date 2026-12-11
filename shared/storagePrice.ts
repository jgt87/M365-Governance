// The price per GB of storage that the operator sets in Settings, Storage (todo, Governance step 9).
// A local setting in the settings file on this computer: never read from or written to the tenant.
// No price is built in: without one the dashboard shows no cost, never 0. Pure, no I/O.
import { z } from "zod";
import { formatNumber } from "./format";

/** Above this a price per GB is a typing error, not a price. */
export const MAX_PRICE_PER_GB = 1_000_000;

/** One GB as formatBytes counts it (1024³ bytes), so the cost fits the storage the dashboard shows. */
export const BYTES_PER_GB = 1024 ** 3;

/** Letters, currency signs, dots and spaces: "EUR", "€", "kr.", "US$". Nothing the settings file reads as syntax. */
const CURRENCY = /^[\p{L}\p{Sc}. ]+$/u;

export const storagePriceSchema = z.object({
  /** The price of one GB of storage for one month. */
  perGb: z.number().finite().min(0).max(MAX_PRICE_PER_GB),
  /** Plain text, shown before the amount. */
  currency: z.string().trim().min(1).max(12).regex(CURRENCY),
});
export type StoragePrice = z.infer<typeof storagePriceSchema>;

/** The setting as the API gives and takes it; null: no price set. */
export const storagePriceSettingSchema = z.object({ price: storagePriceSchema.nullable() });

/**
 * A typed price as a number, or null when it cannot be read. Accepts spaces (also between digit
 * groups) and a decimal comma or point: "0,02", " 1 200.5 ".
 */
export function parsePrice(text: string): number | null {
  const t = text.replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return n <= MAX_PRICE_PER_GB ? n : null;
}

/** The cost of this many bytes for one month at the price. */
export const costOf = (bytes: number, price: StoragePrice): number => (bytes / BYTES_PER_GB) * price.perGb;

/** "EUR 1,234.50": whole units grouped as formatNumber writes them, then two decimals. */
export function formatCost(amount: number, price: StoragePrice): string {
  const [whole, cents] = amount.toFixed(2).split(".");
  return `${price.currency} ${formatNumber(Number(whole))}.${cents}`;
}
