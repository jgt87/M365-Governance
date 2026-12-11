import { describe, expect, it } from "vitest";
import { MODULE_FIXES } from "./fixRegistry";
import { ACTION_LIST_HEADER, actionListCsv, actionsFor, fixFileName, REVIEW_CHANGE, type FixInput } from "./fixes";
import { MODULE_IDS } from "./model";
import { demoTenant } from "./modules/sharepoint/demo";
import { bundlesOf } from "./modules/sharepoint/model";
import { findingsForBundle, RULES } from "./modules/sharepoint/rules";

const NOW = Date.parse("2026-12-01T09:00:00Z");

/** Every finding of the first demo sites, as the dashboard gathers them for a selection. */
function demoInputs(): FixInput[] {
  return bundlesOf(demoTenant()).slice(0, 5).flatMap((b) =>
    findingsForBundle(b, NOW).map((finding) => ({ module: "sharepoint" as const, finding, itemTitle: b.site.title, bundle: b })),
  );
}

describe("actions", () => {
  it("gives each finding its site, address, change, reason and risk", () => {
    const inputs = demoInputs();
    const actions = actionsFor(inputs, MODULE_FIXES);
    expect(actions).toHaveLength(inputs.length);
    const a = actions[0]!;
    const b = bundlesOf(demoTenant())[0]!;
    expect(a.item).toBe(b.site.title);
    expect(a.address).toBe(b.site.url);
    expect(a.why).toBe(RULES[inputs[0]!.finding.kind as keyof typeof RULES].why);
    expect(a.level).toBe(inputs[0]!.finding.level);
  });

  it("asks for a review by hand when the module has no fix table or the item cannot be read", () => {
    const [first] = demoInputs();
    const none = actionsFor([first!], { ...MODULE_FIXES, sharepoint: null })[0]!;
    expect(none.change).toBe(REVIEW_CHANGE);
    expect(none.command).toBeNull();
    const broken = actionsFor([{ ...first!, bundle: { not: "a site" } }], MODULE_FIXES)[0]!;
    expect(broken.change).toBe(REVIEW_CHANGE);
  });

  it("has a fix table, or null, for every module", () => {
    expect(Object.keys(MODULE_FIXES).sort()).toEqual([...MODULE_IDS].sort());
    expect(MODULE_FIXES.sharepoint).not.toBeNull();
  });
});

describe("action list CSV", () => {
  it("writes the header and one line per finding", () => {
    const actions = actionsFor(demoInputs(), MODULE_FIXES);
    const lines = actionListCsv(actions).trimEnd().split("\r\n");
    expect(lines[0]).toBe(ACTION_LIST_HEADER.map((h) => `"${h}"`).join(","));
    expect(lines).toHaveLength(actions.length + 1);
  });

  it("guards cells against formulas", () => {
    const [first] = demoInputs();
    const a = { ...actionsFor([first!], MODULE_FIXES)[0]!, item: "=HYPERLINK(\"x\")", where: "@SUM(1)" };
    const csv = actionListCsv([a]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain(`"'@SUM(1)"`);
  });

  it("names the files from the run id", () => {
    expect(fixFileName("actions", "2026-12-01T09:00:00Z", "csv")).toBe("actions-2026-12-01T09-00-00Z.csv");
    expect(fixFileName("fixes", "../x", "ps1")).toBe("fixes--x.ps1");
  });
});
