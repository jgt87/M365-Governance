import { PublicClientApplication } from "@azure/msal-node";
import { describe, expect, it } from "vitest";
import { CANCELLED, pendingFrom, sendCancel } from "./pendingSignIn";

// Authority metadata given in the test, so MSAL needs no network before it opens the browser.
const LOGIN = "https://login.microsoftonline.com";
const metadata = JSON.stringify({
  authorization_endpoint: `${LOGIN}/organizations/oauth2/v2.0/authorize`,
  token_endpoint: `${LOGIN}/organizations/oauth2/v2.0/token`,
  end_session_endpoint: `${LOGIN}/organizations/oauth2/v2.0/logout`,
  issuer: `${LOGIN}/{tenantid}/v2.0`,
});
const discovery = JSON.stringify({
  tenant_discovery_endpoint: `${LOGIN}/organizations/v2.0/.well-known/openid-configuration`,
  "api-version": "1.1",
  metadata: [{ preferred_network: "login.microsoftonline.com", preferred_cache: "login.windows.net", aliases: ["login.microsoftonline.com", "login.windows.net"] }],
});

const AUTH = "https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize";

describe("pending sign-in", () => {
  it("builds the cancel address from the local redirect and the state", () => {
    const p = pendingFrom(`${AUTH}?client_id=x&redirect_uri=${encodeURIComponent("http://localhost:53122")}&state=abc%3D1`);
    const form = new URLSearchParams(p!.form);
    expect([new URL(p!.redirect).origin, form.get("error"), form.get("state")]).toEqual(["http://localhost:53122", "access_denied", "abc=1"]);
  });

  it("never sends a cancel to another host, or without a state", () => {
    expect(pendingFrom(`${AUTH}?redirect_uri=${encodeURIComponent("https://evil.example/cb")}&state=s`)).toBeNull();
    expect(pendingFrom(`${AUTH}?redirect_uri=${encodeURIComponent("http://localhost.evil.example:1")}&state=s`)).toBeNull();
    expect(pendingFrom(`${AUTH}?redirect_uri=${encodeURIComponent("http://localhost:1")}`)).toBeNull();
    expect(pendingFrom("not a url")).toBeNull();
  });

  it("ends a real MSAL sign-in that waits for the browser", async () => {
    const app = new PublicClientApplication({
      auth: { clientId: "11111111-2222-4333-8444-555555555555", authority: `${LOGIN}/organizations`, authorityMetadata: metadata, cloudDiscoveryMetadata: discovery },
    });
    let opened = "";
    const signIn = app.acquireTokenInteractive({ scopes: ["User.Read"], openBrowser: async (url) => { opened = url; } });
    const settled = signIn.then(() => "signed in", (err: Error) => err.message);
    for (let i = 0; i < 100 && !opened; i++) await new Promise((r) => setTimeout(r, 20));
    const pending = pendingFrom(opened);
    expect(pending).not.toBeNull();
    await sendCancel(pending!);
    expect(await settled).toContain(CANCELLED);
  });
});
