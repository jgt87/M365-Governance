import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { withIds, withModules, withStoragePrice, withTenant, writeIds } from "./settingsFile";

const ID = "11111111-2222-3333-4444-555555555555";
const TENANT = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

describe("settings file (D-023)", () => {
  it("sets both ID lines and keeps the other lines and the line ending", () => {
    const text = "# M365 Governance settings\r\nM365GOV_CLIENT_ID=\r\nM365GOV_TENANT_ID=\r\n# M365GOV_MODULES=sharepoint\r\n";
    expect(withIds(text, { clientId: ID, tenantId: TENANT })).toBe(`# M365 Governance settings\r\nM365GOV_CLIENT_ID=${ID}\r\nM365GOV_TENANT_ID=${TENANT}\r\n# M365GOV_MODULES=sharepoint\r\n`);
  });

  it("adds missing lines, and writes an empty value for the public app", () => {
    expect(withIds("M365GOV_PORT=5230\n", { clientId: null, tenantId: TENANT })).toBe(`M365GOV_PORT=5230\nM365GOV_CLIENT_ID=\nM365GOV_TENANT_ID=${TENANT}\n`);
    expect(withIds("", { clientId: ID, tenantId: null })).toBe(`M365GOV_CLIENT_ID=${ID}\nM365GOV_TENANT_ID=\n`);
  });

  it("refuses a value that is not an ID, so no other setting can be written", () => {
    expect(() => withIds("", { clientId: `${ID}\nM365GOV_DEMO=1`, tenantId: null })).toThrow(/form/);
    expect(() => withIds("", { clientId: null, tenantId: "x" })).toThrow(/form/);
  });

  it("sets the modules line in place of the installer's commented example, then in place of itself", () => {
    const text = "M365GOV_CLIENT_ID=\r\n# M365GOV_MODULES=sharepoint\r\n";
    const once = withModules(text, ["sharepoint", "licenses"]);
    expect(once).toBe("M365GOV_CLIENT_ID=\r\nM365GOV_MODULES=sharepoint,licenses\r\n");
    expect(withModules(once, ["sharepoint"])).toBe("M365GOV_CLIENT_ID=\r\nM365GOV_MODULES=sharepoint\r\n");
    expect(withModules("", ["licenses"])).toBe("M365GOV_MODULES=licenses\n");
  });

  it("sets both storage price lines; no price empties them; a hostile currency is refused", () => {
    const once = withStoragePrice("M365GOV_CLIENT_ID=\n", { perGb: 0.2, currency: "EUR" });
    expect(once).toBe("M365GOV_CLIENT_ID=\nM365GOV_STORAGE_PRICE=0.2\nM365GOV_STORAGE_CURRENCY=EUR\n");
    expect(withStoragePrice(once, null)).toBe("M365GOV_CLIENT_ID=\nM365GOV_STORAGE_PRICE=\nM365GOV_STORAGE_CURRENCY=\n");
    expect(() => withStoragePrice("", { perGb: 1, currency: "EUR\nM365GOV_DEMO=1" })).toThrow();
    expect(() => withStoragePrice("", { perGb: -1, currency: "EUR" })).toThrow();
  });

  it("keeps the file before the change as .bak", async () => {
    const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), "m365gov-settings-")));
    const file = path.join(dir, "settings.env");
    writeFileSync(file, "M365GOV_CLIENT_ID=\n");
    await writeIds(file, { clientId: ID, tenantId: null });
    expect(readFileSync(file, "utf8")).toContain(`M365GOV_CLIENT_ID=${ID}`);
    expect(readFileSync(`${file}.bak`, "utf8")).toBe("M365GOV_CLIENT_ID=\n");
  });
});

describe("withTenant", () => {
  const id = "1A2B3C4D-0000-4000-8000-123456789ABC";
  it("sets the name and the ID lines in lower case, keeping the other lines", () => {
    expect(withTenant("M365GOV_MODULES=sharepoint\n", { name: "Contoso", id })).toBe(
      `M365GOV_MODULES=sharepoint\nM365GOV_TENANT_NAME=contoso\nM365GOV_TENANT_ID=${id.toLowerCase()}\n`,
    );
  });

  it("empties both lines for null, and refuses a value with a space before or after", () => {
    expect(withTenant("M365GOV_TENANT_NAME=contoso\n", { name: null, id: null })).toBe("M365GOV_TENANT_NAME=\nM365GOV_TENANT_ID=\n");
    expect(() => withTenant("", { name: " contoso", id: null })).toThrow();
    expect(() => withTenant("", { name: null, id: `${id} ` })).toThrow();
  });
});
