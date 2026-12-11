import { describe, expect, it } from "vitest";
import { ALL, screensFor } from "./a11yScope.mjs";

const S = (name: string, module: string | null = null, home = false) => ({ name, module, home });
const screens = [
  S("findings", null, true), S("findings: item panel"), S("findings: group opened"),
  S("licenses/products", "licenses"), S("licenses/products: item panel", "licenses"),
  S("sharepoint/sites", "sharepoint"), S("sharepoint/sites: item panel", "sharepoint"),
  S("settings: appearance"), S("settings: modules"), S("banner: failed requests"), S("scan sites"),
];

describe("screensFor", () => {
  it("scans nothing for tests, server code and docs", () => {
    expect(screensFor(["server/app.ts", "src/lib/format.test.ts", "docs/STATUS.md", "README.md", "scripts/release.mjs"], screens)).toEqual([]);
  });

  it("scans a module's screens for a change in that module", () => {
    expect(screensFor(["src/modules/licenses/LicenseDetails.tsx", "shared/modules/licenses/rules.ts"], screens)).toEqual(["licenses/products", "licenses/products: item panel"]);
  });

  it("scans the screens a component draws", () => {
    expect(screensFor(["src/components/settings/Modules.tsx"], screens)).toEqual(["settings: appearance", "settings: modules"]);
    expect(screensFor(["src/components/RequestFailures.tsx"], screens)).toEqual(["findings", "banner: failed requests"]);
    expect(screensFor(["src/components/ItemPanel.tsx"], screens)).toEqual(["findings: item panel", "licenses/products: item panel", "sharepoint/sites: item panel"]);
  });

  it("scans every screen for styles, common code, the scan itself or a file it does not know", () => {
    for (const f of ["src/styles/base.css", "shared/registry.ts", "src/components/App.tsx", "design-check.json", "scripts/check-a11y-all.mjs", "tools/design/check-a11y.mjs", "package.json"]) {
      expect(screensFor([f], screens), f).toBe(ALL);
    }
  });
});
