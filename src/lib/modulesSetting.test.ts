import { describe, expect, it } from "vitest";
import { flipped, isLast, LAST_MODULE, RUN_BUSY, savedText, switchBlocked } from "./modulesSetting";

describe("Settings, Modules", () => {
  it("keeps the last module on and blocks every switch during a run", () => {
    expect(switchBlocked("sharepoint", ["sharepoint"], false)).toBe(LAST_MODULE);
    expect(switchBlocked("licenses", ["sharepoint"], false)).toBeNull();
    expect(switchBlocked("sharepoint", ["sharepoint", "licenses"], false)).toBeNull();
    expect(switchBlocked("licenses", ["sharepoint"], true)).toBe(RUN_BUSY);
  });

  it("knows the last module that is on", () => {
    expect(isLast("sharepoint", ["sharepoint"])).toBe(true);
    expect(isLast("sharepoint", ["sharepoint", "licenses"])).toBe(false);
    expect(isLast("licenses", ["sharepoint"])).toBe(false);
  });

  it("flips one module and keeps the others", () => {
    expect(flipped("licenses", ["sharepoint"])).toEqual(["sharepoint", "licenses"]);
    expect(flipped("sharepoint", ["sharepoint", "licenses"])).toEqual(["licenses"]);
  });

  it("asks for a new sign-in only when a module is turned on outside demo mode", () => {
    expect(savedText(true, false)).toMatch(/Sign in again/);
    expect(savedText(false, false)).not.toMatch(/Sign in again/);
    expect(savedText(true, true)).toMatch(/Demo mode/);
  });
});
