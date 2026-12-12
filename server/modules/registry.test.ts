import { describe, expect, it } from "vitest";
import { scopesFor, SIGN_IN_SCOPE } from "./registry";

describe("scopesFor", () => {
  it("asks for the modules' read scopes, each once, in a fixed order", () => {
    const s = scopesFor(["sharepoint", "guests"]);
    expect(s).toEqual([...new Set(s)].sort());
    expect(s.length).toBeGreaterThan(1);
  });

  it("asks for the account's own profile when the modules that are on read with PowerShell only", () => {
    expect(scopesFor(["teams"])).toEqual([SIGN_IN_SCOPE]);
    expect(scopesFor(["sharepoint", "teams"])).not.toContain(SIGN_IN_SCOPE);
  });
});
