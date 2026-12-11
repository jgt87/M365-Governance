import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { expectedGrey, GREY_OUT, rootDir, scopePalette } from "./palettes.mjs";

describe("palettes", () => {
  it("narrows every :root selector to the grey palette, the light and dark ones too", () => {
    const css = ':root {\n  --a: 1;\n}\n@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {\n    --a: 2;\n  }\n}\n:root[data-theme="dark"] {\n  --a: 2;\n}\n';
    const out = scopePalette(css);
    expect(out).toContain(':root[data-palette="grey"] {');
    expect(out).toContain(':root[data-palette="grey"]:not([data-theme="light"]) {');
    expect(out).toContain(':root[data-palette="grey"][data-theme="dark"] {');
    expect(out.match(/:root(?!\[data-palette)/g)).toBeNull();
  });

  it("the grey palette file is current with the kit tokens (run npm run palettes)", () => {
    expect(readFileSync(path.join(rootDir(), GREY_OUT), "utf8")).toBe(expectedGrey());
  });
});
