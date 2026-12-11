// Delegated sign-in (D-002) with MSAL Node. Tokens live in memory only (D-009): nothing is written
// to disk, so closing the tool signs out, and a copied disk or profile holds no token. During a
// run MSAL renews the access token from the refresh token it keeps in memory. Only read scopes
// (D-006), and only those of the modules that are on (server/modules/registry.ts). Never log a
// token or an auth code.
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { PublicClientApplication, type AccountInfo } from "@azure/msal-node";
import type { Resource } from "../graph/client";
import { CANCELLED, pendingFrom, sendCancel, SIGN_IN_TIMEOUT_MS, type PendingSignIn } from "./pendingSignIn";

/** The message of a sign-in error, as the dashboard shows it. */
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

export const sharePointScope = (host: string) => `https://${host}/AllSites.Read`;

/** Token cache files that versions before D-009 wrote; removed at start so no token stays on disk. */
export const OLD_CACHE_FILES = ["token-cache.bin", "token-cache.bin.lockfile"];

const PAGE = (text: string) => `<!doctype html><title>M365 Governance</title><p style="font:14px system-ui">${text}</p>`;

/** Opens the sign-in page in the default browser, without a shell. */
function openBrowser(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = execFile("rundll32", ["url.dll,FileProtocolHandler", url], (err) => (err ? reject(err) : resolve()));
    child.on("error", reject);
  });
}

/** Deletes token cache files an earlier version left in the data folder; returns the names removed. */
export async function removeOldCache(dataDir: string): Promise<string[]> {
  const removed: string[] = [];
  for (const name of OLD_CACHE_FILES) {
    try {
      await fs.rm(path.join(dataDir, name));
      removed.push(name);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
  }
  return removed;
}

/**
 * Microsoft's public app, "Microsoft Graph Command Line Tools", used when no own app registration
 * is set (D-023). Microsoft Learn, "Verify first-party Microsoft applications in sign-in reports".
 */
export const PUBLIC_CLIENT_ID = "14d82eec-204b-4c2f-b7e8-296a70dab67e";

/** The Graph scope that lists the tenant's app registrations; asked only when the operator looks for one. */
export const APP_LIST_SCOPE = "Application.Read.All";

/** The sign-in page shows the account picker every time, never a silent sign-in with the browser's account. */
export const SIGN_IN_PROMPT = "select_account";

/** Which app the sign-in uses: the own app registration, or Microsoft's public app. */
export type AppMode = "own" | "public";

export interface AppIds {
  clientId: string | null;
  tenantId: string | null;
}

export const appMode = (ids: AppIds): AppMode => (ids.clientId ? "own" : "public");

/** The MSAL settings for the IDs: the public app and any work account when no IDs are set. */
export function msalAuth(ids: AppIds): { clientId: string; authority: string } {
  return { clientId: ids.clientId ?? PUBLIC_CLIENT_ID, authority: `https://login.microsoftonline.com/${ids.tenantId ?? "organizations"}` };
}

/** Why SharePoint cannot be read with the public app: shown per site as "not readable". */
export const PUBLIC_APP_SHAREPOINT =
  "Microsoft's public app cannot read SharePoint directly. Connect an own app registration in Settings to read this part.";

export class SignIn {
  private account: AccountInfo | null = null;
  private pending: PendingSignIn | null = null;
  private spHost: string | null = null;
  /** Set after the first SharePoint token the public app did not get, so no run asks again per site. */
  private spRefused = false;

  private constructor(
    private readonly app: PublicClientApplication,
    private readonly graphScopes: string[],
    readonly ids: AppIds,
  ) {}

  /** `graphScopes`: the Graph scopes of the modules that are on. */
  static async create(ids: AppIds, dataDir: string, graphScopes: string[], log: (text: string) => void): Promise<SignIn> {
    const removed = await removeOldCache(dataDir);
    if (removed.length) log(`removed an old sign-in cache from the data folder (${removed.join(", ")}); tokens are now kept in memory only`);
    // No cache plugin: MSAL keeps its token cache in this process's memory only.
    const app = new PublicClientApplication({ auth: msalAuth(ids) });
    return new SignIn(app, graphScopes, ids);
  }

  get mode(): AppMode {
    return appMode(this.ids);
  }

  get user(): string | null {
    return this.account?.username ?? null;
  }

  /** The tenant of the runs: the one set, else the signed-in account's. */
  get tenantId(): string | null {
    return this.ids.tenantId ?? this.account?.tenantId ?? null;
  }

  setSharePointHost(host: string): void {
    if (!/^[a-z0-9-]+\.sharepoint\.com$/i.test(host)) throw new Error("Unexpected SharePoint host.");
    this.spHost = host;
  }

  async interactive(): Promise<string> {
    const result = await this.waiting(() =>
      this.app.acquireTokenInteractive({
        scopes: this.graphScopes,
        // Always ask which account: the browser is often signed in with the operator's daily account,
        // and the run needs the separate administrator account (SharePoint Administrator).
        prompt: SIGN_IN_PROMPT,
        openBrowser: this.openTracked,
        successTemplate: PAGE("Signed in. You can close this tab and go back to M365 Governance."),
        errorTemplate: PAGE("Sign-in failed or cancelled. Go back to M365 Governance and try again."),
      }),
    );
    this.account = result.account;
    return result.account?.username ?? "";
  }

  /** Ends a sign-in that waits for the browser; false when none waits. */
  async cancel(): Promise<boolean> {
    const p = this.pending;
    if (!p) return false;
    this.pending = null;
    // MSAL's own server on this computer answers, then the sign-in ends with an error.
    await sendCancel(p);
    return true;
  }

  private readonly openTracked = async (url: string): Promise<void> => {
    this.pending = pendingFrom(url);
    await openBrowser(url);
  };

  /** Runs an interactive sign-in that ends by itself after SIGN_IN_TIMEOUT_MS. */
  private async waiting<T>(start: () => Promise<T>): Promise<T> {
    const timer = setTimeout(() => void this.cancel(), SIGN_IN_TIMEOUT_MS);
    try {
      return await start();
    } catch (err) {
      throw new Error(err instanceof Error && err.message.includes(CANCELLED) ? CANCELLED : errorText(err));
    } finally {
      clearTimeout(timer);
      this.pending = null;
    }
  }

  async signOut(): Promise<void> {
    if (this.account) await this.app.getTokenCache().removeAccount(this.account);
    this.account = null;
  }

  /** A token for the resource, from memory or a refresh. Throws when sign-in is needed. */
  token = async (resource: Resource): Promise<string> => {
    if (!this.account) throw new Error("Sign in first.");
    if (resource === "sharepoint" && !this.spHost) throw new Error("SharePoint host is not known yet.");
    if (resource === "sharepoint" && this.spRefused) throw new Error(PUBLIC_APP_SHAREPOINT);
    const scopes = resource === "graph" ? this.graphScopes : [sharePointScope(this.spHost!)];
    try {
      const result = await this.app.acquireTokenSilent({ account: this.account, scopes });
      return result.accessToken;
    } catch (err) {
      if (resource !== "sharepoint" || this.mode !== "public") throw err;
      this.spRefused = true;
      throw new Error(PUBLIC_APP_SHAREPOINT);
    }
  };

  /**
   * A Graph token with other read scopes (the app registration list): from memory, else the
   * sign-in page asks for them once. Only `.Read` scopes (D-006).
   */
  async tokenWith(scopes: string[]): Promise<string> {
    if (!this.account) throw new Error("Sign in first.");
    if (scopes.some((s) => !/\.Read(\.All)?$/.test(s))) throw new Error("Only read permissions are asked for.");
    try {
      return (await this.app.acquireTokenSilent({ account: this.account, scopes })).accessToken;
    } catch {
      const account = this.account;
      const result = await this.waiting(() =>
        this.app.acquireTokenInteractive({
          scopes,
          loginHint: account.username,
          openBrowser: this.openTracked,
          successTemplate: PAGE("Permission given. You can close this tab and go back to M365 Governance."),
          errorTemplate: PAGE("The permission was not given. Go back to M365 Governance."),
        }),
      );
      return result.accessToken;
    }
  }
}
