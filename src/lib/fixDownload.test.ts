import { describe, expect, it } from "vitest";
import { findingKey, type Finding } from "../../shared/findings";
import { demoTenant } from "../../shared/modules/sharepoint/demo";
import { bundlesOf } from "../../shared/modules/sharepoint/model";
import { findingsForBundle } from "../../shared/modules/sharepoint/rules";
import { actionListFile, fixScriptFile, gatherInputs, type ItemReader } from "./fixDownload";
import { NO_SELECTION, setRows } from "./findingSelection";

const NOW = Date.parse("2026-12-01T09:00:00Z");
const bundles = bundlesOf(demoTenant()).slice(0, 6);
const findings = new Map<string, Finding[]>(bundles.map((b) => [b.site.id, findingsForBundle(b, NOW)]));
const read: ItemReader = async (_m, id) => ({ bundle: bundles.find((b) => b.site.id === id), findings: findings.get(id) ?? [] });

function pickAll() {
  return bundles.reduce((s, b) => {
    const keys = findings.get(b.site.id)!.map((f) => findingKey("sharepoint", f.id));
    return setRows(s, keys, { module: "sharepoint", itemId: b.site.id, title: b.site.title }, true);
  }, NO_SELECTION);
}

describe("fix downloads", () => {
  it("gathers every picked finding with its item, in pick order", async () => {
    const sel = pickAll();
    const { inputs, missing } = await gatherInputs(sel, read);
    expect(missing).toBe(0);
    expect(inputs.map((i) => findingKey(i.module, i.finding.id))).toEqual([...sel.keys()]);
  });

  it("counts picked findings an item no longer has", async () => {
    const b = bundles[0]!;
    const sel = setRows(NO_SELECTION, ["sharepoint:gone"], { module: "sharepoint", itemId: b.site.id, title: b.site.title }, true);
    expect(await gatherInputs(sel, read)).toEqual({ inputs: [], missing: 1 });
  });

  it("builds the action list and the script with file names from the run", async () => {
    const { inputs } = await gatherInputs(pickAll(), read);
    const csv = actionListFile("20261201T090000Z", inputs);
    expect(csv.name).toBe("actions-20261201T090000Z.csv");
    expect(csv.text.trimEnd().split("\r\n")).toHaveLength(inputs.length + 1);
    const ps = fixScriptFile({ id: "20261201T090000Z", tenantId: "00000000-0000-4000-8000-000000000000", tenantDomain: "demo-tenant.example" }, inputs, "2026-12-11T10:00:00Z");
    expect(ps.name).toBe("fixes-20261201T090000Z.ps1");
    expect(ps.text.charCodeAt(0)).toBe(0xfeff);
    expect(ps.text).toContain("$TenantName = 'demo-tenant.example'");
  });
});
