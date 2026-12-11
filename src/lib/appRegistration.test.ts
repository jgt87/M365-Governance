import { describe, expect, it } from "vitest";
import { clientIdError, findBlocked, modeText, PUBLIC_APP_NAME } from "./appRegistration";

describe("app registration settings (D-023)", () => {
  it("accepts a client ID and says what is wrong with anything else", () => {
    expect(clientIdError(" 1a2b3c4d-0000-4000-8000-123456789abc ")).toBeNull();
    expect(clientIdError("")).toMatch(/Enter/);
    expect(clientIdError("1a2b3c4d")).toMatch(/form/);
  });

  it("names the app the sign-in uses", () => {
    expect(modeText({ mode: "public", clientId: null, tenantId: null })).toContain(PUBLIC_APP_NAME);
    expect(modeText({ mode: "own", clientId: "x", tenantId: null })).toMatch(/own app registration/);
  });

  it("gives the reason the list cannot be read now", () => {
    expect(findBlocked(true, "a@contoso.example", false)).toMatch(/demo/);
    expect(findBlocked(false, null, false)).toMatch(/Sign in/);
    expect(findBlocked(false, "a@contoso.example", true)).toMatch(/after the collection run/);
    expect(findBlocked(false, "a@contoso.example", false)).toBeNull();
  });
});
