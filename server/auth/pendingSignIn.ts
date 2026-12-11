// Ending a sign-in that waits for the browser. MSAL 7 offers no way to stop acquireTokenInteractive:
// its local redirect server waits until the browser comes back, so a closed tab left the dashboard
// on "Signing in..." (operator, 2026-12-11). Cancel answers that server the way Microsoft's page
// does when the person cancels: a form post to the redirect address with error=access_denied and
// the same state (MSAL 7 takes only form posts there). MSAL then ends the sign-in with an error and
// closes its server. The request goes to this computer only (localhost), never to the tenant:
// pendingFrom refuses any other host, and tests/readOnly.test.ts holds that.
import { request } from "node:http";
import { BIND_HOST } from "../http/guard";

/** A sign-in on its way: MSAL's local redirect address and the form that ends it. */
export interface PendingSignIn {
  redirect: string;
  form: string;
}

/** Longest wait for the browser before the sign-in ends by itself. */
export const SIGN_IN_TIMEOUT_MS = 300_000; // 5 minutes

export const CANCELLED = "The sign-in was cancelled.";

const parse = (text: string): URL | null => {
  try {
    return new URL(text);
  } catch {
    return null;
  }
};

/** The cancel of a sign-in page URL, or null when the URL has no local redirect and state. */
export function pendingFrom(authUrl: string): PendingSignIn | null {
  const url = parse(authUrl);
  const redirect = url?.searchParams.get("redirect_uri");
  const state = url?.searchParams.get("state");
  const target = redirect ? parse(redirect) : null;
  if (!target || !state) return null;
  // Only MSAL's own server on this computer.
  if (target.protocol !== "http:" || !["localhost", BIND_HOST].includes(target.hostname)) return null;
  const form = new URLSearchParams({ error: "access_denied", error_description: CANCELLED, state }).toString();
  return { redirect: target.toString(), form };
}

/** Sends the cancel to MSAL's server on this computer; resolves whether it answered or not. */
export function sendCancel(p: PendingSignIn): Promise<void> {
  return new Promise((resolve) => {
    const req = request(p.redirect, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } }, (res) => {
      res.resume();
      res.on("end", () => resolve());
    });
    req.setTimeout(5000, () => req.destroy());
    req.on("error", () => resolve());
    req.on("close", () => resolve());
    req.end(p.form);
  });
}
