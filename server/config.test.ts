import path from "node:path";
import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig, settingsFileFor } from "./config";

const ROOT = path.resolve("app");
const ID = "11111111-2222-4333-8444-555555555555";

describe("configuration (D-023)", () => {
  it("starts without IDs: the sign-in uses Microsoft's public app", () => {
    const cfg = loadConfig({}, ROOT);
    expect(cfg.clientId).toBeNull();
    expect(cfg.tenantId).toBeNull();
  });

  it("reads empty IDs in settings.env as not set, and trims them", () => {
    expect(loadConfig({ M365GOV_CLIENT_ID: "", M365GOV_TENANT_ID: "  " }, ROOT)).toMatchObject({ clientId: null, tenantId: null });
    expect(loadConfig({ M365GOV_CLIENT_ID: ` ${ID} ` }, ROOT).clientId).toBe(ID);
  });

  it("reads the storage price only with both parts; none set means no price, never 0", () => {
    expect(loadConfig({}, ROOT).storagePrice).toBeNull();
    expect(loadConfig({ M365GOV_STORAGE_PRICE: "", M365GOV_STORAGE_CURRENCY: "" }, ROOT).storagePrice).toBeNull();
    expect(loadConfig({ M365GOV_STORAGE_PRICE: "0.2" }, ROOT).storagePrice).toBeNull();
    expect(loadConfig({ M365GOV_STORAGE_PRICE: "0.2", M365GOV_STORAGE_CURRENCY: "EUR" }, ROOT).storagePrice).toEqual({ perGb: 0.2, currency: "EUR" });
    expect(() => loadConfig({ M365GOV_STORAGE_PRICE: "-1", M365GOV_STORAGE_CURRENCY: "EUR" }, ROOT)).toThrow(ConfigError);
  });

  it("refuses an ID in the wrong form and names the settings file", () => {
    const home = path.resolve("home");
    expect(() => loadConfig({ M365GOV_CLIENT_ID: "abc", M365GOV_HOME: home }, ROOT)).toThrow(ConfigError);
    expect(() => loadConfig({ M365GOV_CLIENT_ID: "abc", M365GOV_HOME: home }, ROOT)).toThrow(path.join(home, "settings.env"));
    expect(() => loadConfig({ M365GOV_CLIENT_ID: "abc" }, ROOT)).not.toThrow(/\.env\.example/);
  });

  it("keeps the IDs in settings.env of the home folder when installed, else in .env", () => {
    expect(settingsFileFor({ M365GOV_HOME: "C:/x/M365 Governance" }, ROOT)).toBe(path.join("C:/x/M365 Governance", "settings.env"));
    expect(settingsFileFor({}, ROOT)).toBe(path.join(ROOT, ".env"));
  });
});
