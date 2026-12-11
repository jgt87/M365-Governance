// The tenant's app registrations, for Settings, App registration (D-023): a read of
// GET /applications (Application.Read.All). An app registration fits when it lets this tool sign
// in: a public client redirect on http://localhost, as MSAL Node's sign-in page needs.
import { GRAPH } from "../graph/client";
import type { AppMode } from "./signin";

export const APPS_URL = `${GRAPH}/v1.0/applications?$select=appId,displayName,publicClient&$top=999`;

export interface GraphApplication {
  appId?: string;
  displayName?: string | null;
  publicClient?: { redirectUris?: string[] } | null;
}

export interface AppRegistration {
  clientId: string;
  name: string;
  /** True when it has a public client redirect on http://localhost, so the sign-in can use it. */
  fits: boolean;
}

/** What the server signs in with now. */
export interface AppState {
  mode: AppMode;
  clientId: string | null;
  tenantId: string | null;
}

const LOCALHOST = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/i;

/** The registrations, those that fit first, then by name. */
export function registrationsFrom(apps: GraphApplication[]): AppRegistration[] {
  return apps
    .filter((a): a is GraphApplication & { appId: string } => typeof a.appId === "string" && a.appId.length > 0)
    .map((a) => ({ clientId: a.appId, name: a.displayName?.trim() || "(no name)", fits: (a.publicClient?.redirectUris ?? []).some((u) => LOCALHOST.test(u)) }))
    .sort((x, y) => Number(y.fits) - Number(x.fits) || x.name.localeCompare(y.name));
}
