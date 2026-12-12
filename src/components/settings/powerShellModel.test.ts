import { describe, expect, it } from "vitest";
import { PS_MODULE_IDS, type PsModuleId, type PsSessionStatus } from "../../lib/api";
import { actionBlocked, connectionOf, installCommandOf, isWaiting, moduleBlocked, moduleText, NOT_INSTALLED_TEXT, pollsAgain, PS_MODULE_READS, PS_MODULE_TITLE, stateText } from "./powerShellModel";

type Mod = PsSessionStatus["modules"][number];
const INSTALL = "Install-Module -Name Some.Module -Scope CurrentUser";
const mods = (over: Partial<Record<PsModuleId, Partial<Mod>>> = {}): Mod[] =>
  PS_MODULE_IDS.map((module) => ({ module, installed: true, install: INSTALL, why: null, ...over[module] }));
const status = (over: Partial<PsSessionStatus> = {}): PsSessionStatus => ({ state: "off", connected: [], why: null, modules: mods(), checking: false, ...over });

describe("powerShellModel", () => {
  it("reads the status again only while PowerShell starts or waits for the sign-in", () => {
    expect(isWaiting(null)).toBe(false);
    expect(["off", "starting", "connecting", "connected", "failed"].filter((state) => isWaiting(status({ state: state as PsSessionStatus["state"] })))).toEqual(["starting", "connecting"]);
  });

  it("says the sign-in can take minutes, and adds the server's reason", () => {
    expect(stateText(status({ state: "connecting" }))).toMatch(/PowerShell window.*minutes/);
    expect(stateText(status({ state: "failed", why: "The module is not installed." }))).toBe("PowerShell failed. The module is not installed.");
  });

  it("shows a module's own failure on its row, not in the shared line", () => {
    const why = "Access denied";
    const s = status({ state: "failed", why, modules: mods({ exchange: { why } }) });
    expect(stateText(s)).toBe("PowerShell failed.");
    expect(moduleText(s, "exchange")).toBe("Not connected. Access denied");
    expect(moduleText(s, "teams")).toBe("Not connected.");
  });

  it("says a missing module is not installed, gives its command and turns its Connect off", () => {
    const s = status({ state: "failed", why: "not loaded", modules: mods({ sharepoint: { installed: false, why: "not loaded" } }) });
    expect(moduleText(s, "sharepoint")).toBe(NOT_INSTALLED_TEXT);
    expect(installCommandOf(s, "sharepoint")).toBe(INSTALL);
    expect(installCommandOf(s, "exchange")).toBeNull();
    expect(installCommandOf(null, "exchange")).toBeNull();
    expect(moduleBlocked(null, s, "sharepoint")).toBe("Install the module first.");
    expect(moduleBlocked(null, s, "exchange")).toBeNull();
    expect(moduleBlocked("Wait until the run is done.", s, "exchange")).toMatch(/run/);
    expect(stateText(s)).toBe("PowerShell failed.");
  });

  it("reads the status again while the module check runs, and says so on a row not known yet", () => {
    const s = status({ checking: true, modules: mods({ teams: { installed: null } }) });
    expect(pollsAgain(s)).toBe(true);
    expect(isWaiting(s)).toBe(false);
    expect(actionBlocked(false, false, s)).toBeNull();
    expect(moduleText(s, "teams")).toBe("Checking whether the module is installed.");
    expect(moduleText(s, "exchange")).toBe("Not connected.");
    expect(pollsAgain(status())).toBe(false);
    expect(pollsAgain(status({ state: "connecting" }))).toBe(true);
    expect(pollsAgain(null)).toBe(false);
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
