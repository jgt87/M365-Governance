import { describe, expect, it } from "vitest";
import { registrationsFrom } from "./appRegistrations";
import { appMode, msalAuth, PUBLIC_CLIENT_ID } from "./signin";

const ID = "11111111-2222-3333-4444-555555555555";
const TENANT = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

describe("app the sign-in uses (D-023)", () => {
  it("uses Microsoft's public app and any work account without IDs", () => {
    expect(appMode({ clientId: null, tenantId: null })).toBe("public");
    expect(msalAuth({ clientId: null, tenantId: null })).toEqual({ clientId: PUBLIC_CLIENT_ID, authority: "https://login.microsoftonline.com/organizations" });
  });

  it("uses the own app registration and its tenant when set", () => {
    expect(appMode({ clientId: ID, tenantId: TENANT })).toBe("own");
    expect(msalAuth({ clientId: ID, tenantId: TENANT })).toEqual({ clientId: ID, authority: `https://login.microsoftonline.com/${TENANT}` });
  });
});

describe("app registrations", () => {
  it("lists those with a localhost public client redirect first, then by name", () => {
    const list = registrationsFrom([
      { appId: "b", displayName: "Zeta tool", publicClient: { redirectUris: ["http://localhost"] } },
      { appId: "a", displayName: "Alpha web", publicClient: { redirectUris: [] } },
      { appId: "c", displayName: null, publicClient: { redirectUris: ["http://127.0.0.1:5000/"] } },
      { appId: "d", displayName: "Beta", publicClient: { redirectUris: ["https://localhost.evil.example"] } },
      { displayName: "no id" },
    ]);
    expect(list).toEqual([
      { clientId: "c", name: "(no name)", fits: true },
      { clientId: "b", name: "Zeta tool", fits: true },
      { clientId: "a", name: "Alpha web", fits: false },
      { clientId: "d", name: "Beta", fits: false },
    ]);
  });
});
