import { describe, expect, it } from "vitest";
import { MAX_PRICE_PER_GB } from "../../shared/storagePrice";
import { currencyError, priceAfterKey, priceError } from "./priceField";

describe("storage price fields", () => {
  it("steps the price with the arrows and Page keys, clamped, and goes to the ends with Home and End", () => {
    expect(priceAfterKey("ArrowUp", 0.2)).toBe(0.21);
    expect(priceAfterKey("ArrowDown", 0)).toBe(0);
    expect(priceAfterKey("PageUp", 0.2)).toBe(0.3);
    expect(priceAfterKey("PageDown", 0.05)).toBe(0);
    expect(priceAfterKey("Home", 5)).toBe(0);
    expect(priceAfterKey("End", 5)).toBe(MAX_PRICE_PER_GB);
    expect(priceAfterKey("a", 5)).toBeNull();
  });

  it("names the expected form for what cannot be read", () => {
    expect(priceError("0,20")).toBeNull();
    expect(priceError("abc")).toMatch(/such as 0.20/);
    expect(currencyError("€")).toBeNull();
    expect(currencyError("")).toMatch(/such as EUR/);
    expect(currencyError("EUR#")).not.toBeNull();
  });
});
