import { describe, expect, it } from "vitest";
import { PS_MODULE_IDS, type PsSessionStatus } from "../../lib/api";
import { actionBlocked, connectionOf, isWaiting, moduleText, PS_MODULE_READS, PS_MODULE_TITLE, stateText } from "./powerShellModel";

const status = (over: Partial<PsSessionStatus> = {}): PsSessionStatus => ({ state: "off", connected: [], why: null, ...over });

describe("powerShellModel", () => {
  it("reads the status again only while PowerShell starts or waits for the sign-in", () => {
    expect(isWaiting(null)).toBe(false);
    expect(["off", "starting", "connecting", "connected", "failed"].filter((state) => isWaiting(status({ state: state as PsSessionStatus["state"] })))).toEqual(["starting", "connecting"]);
  });

  it("says the sign-in can take minutes, and adds the server's reason", () => {
    expect(stateText(status({ state: "connecting" }))).toMatch(/PowerShell window.*minutes/);
    expect(stateText(status({ state: "failed", why: "The module is not installed." }))).toBe("PowerShell failed. The module is not installed.");
  });

  it("names the account of a connected module", () => {
    const s = status({ state: "connected", connected: [{ module: "sharepoint", account: "admin@demo-tenant.example" }, { module: "exchange", account: null }] });
    expect(moduleText(s, "sharepoint")).toBe("Connected as admin@demo-tenant.example.");
    expect(moduleText(s, "exchange")).toBe("Connected.");
    expect(moduleText(status(), "exchange")).toBe("Not connected.");
    expect(connectionOf(null, "sharepoint")).toBeNull();
  });

  it("names and describes every PowerShell module, Teams included", () => {
    expect(Object.keys(PS_MODULE_TITLE)).toEqual([...PS_MODULE_IDS]);
    expect(Object.keys(PS_MODULE_READS)).toEqual([...PS_MODULE_IDS]);
    expect(PS_MODULE_TITLE.teams).toBe("Microsoft Teams");
  });

  it("blocks the buttons in demo mode, during a run and while a sign-in waits", () => {
    expect(actionBlocked(false, false, status())).toBeNull();
    expect(actionBlocked(true, false, status())).toMatch(/Demo/);
    expect(actionBlocked(false, true, status())).toMatch(/run/);
    expect(actionBlocked(false, false, status({ state: "connecting" }))).toMatch(/sign-in/);
    expect(actionBlocked(false, false, status(), true)).toMatch(/sign-in/);
  });
});
