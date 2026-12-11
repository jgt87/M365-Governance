// The storage price fields of Settings, Storage: key steps of the price field (a number input,
// el-text-field) and the messages for what cannot be read. Pure.
import { MAX_PRICE_PER_GB, parsePrice, storagePriceSchema } from "../../shared/storagePrice";
import { formatNumber } from "./format";

/** One arrow key press changes the price by this much; Page Up and Page Down by ten of it. */
export const PRICE_STEP = 0.01;

const KEY_STEPS: Record<string, number> = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 };
const KEY_ENDS: Record<string, number> = { Home: 0, End: MAX_PRICE_PER_GB };

const clamp = (n: number) => Math.min(MAX_PRICE_PER_GB, Math.max(0, n));
const toStep = (n: number) => Math.round(n / PRICE_STEP) * PRICE_STEP;

/** The price after a key press, clamped and rounded to the step; null: the key does not change it. */
export function priceAfterKey(key: string, value: number): number | null {
  if (key in KEY_ENDS) return KEY_ENDS[key]!;
  const steps = KEY_STEPS[key];
  return steps === undefined ? null : Number(clamp(toStep(value + steps * PRICE_STEP)).toFixed(2));
}

/** What is wrong with a typed price, or null when it can be read. */
export const priceError = (text: string): string | null =>
  parsePrice(text) === null ? `Enter the price per GB as a number from 0 to ${formatNumber(MAX_PRICE_PER_GB)}, such as 0.20 or 0,20.` : null;

/** What is wrong with a typed currency, or null when it can be used. */
export const currencyError = (text: string): string | null =>
  storagePriceSchema.shape.currency.safeParse(text).success ? null : "Enter the currency in letters or a sign, up to 12 characters, such as EUR or €.";
