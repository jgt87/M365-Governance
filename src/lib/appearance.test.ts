import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MODE_KEY, modeOf, PALETTE_KEY, paletteOf } from "./appearance";

describe("appearance", () => {
  it("follows the computer and uses blue unless a valid choice is kept", () => {
    expect(modeOf(null)).toBe("system");
    expect(modeOf("dark")).toBe("dark");
    expect(modeOf("sepia")).toBe("system");
    expect(paletteOf(null)).toBe("blue");
    expect(paletteOf("grey")).toBe("grey");
    expect(paletteOf("red")).toBe("blue");
  });

  it("the early script reads the same keys, so a kept choice shows before the first paint", () => {
    const early = readFileSync(new URL("../../public/theme-init.js", import.meta.url), "utf8");
    expect(early).toContain(`"${MODE_KEY}"`);
    expect(early).toContain(`"${PALETTE_KEY}"`);
  });
});
