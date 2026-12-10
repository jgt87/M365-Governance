import { describe, expect, it } from "vitest";
import { formatCount } from "./format";

describe("formatCount", () => {
  it("pluralises", () => {
    expect(formatCount(0, "item")).toBe("0 items");
    expect(formatCount(1, "item")).toBe("1 item");
  });
  it("rejects invalid input", () => {
    expect(() => formatCount(-1, "item")).toThrow(RangeError);
  });
});
