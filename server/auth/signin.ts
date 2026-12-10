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

export class SignIn {
  private account: AccountInfo | null = null;
  private spHost: string | null = null;

  private constructor(
    private readonly app: PublicClientApplication,
    private readonly graphScopes: string[],
  ) {}

  /** `graphScopes`: the Graph scopes of the modules that are on. */
  static async create(clientId: string, tenantId: string, dataDir: string, graphScopes: string[], log: (text: string) => void): Promise<SignIn> {
    const removed = await removeOldCache(dataDir);
    if (removed.length) log(`removed an old sign-in cache from the data folder (${removed.join(", ")}); tokens are now kept in memory only`);
    // No cache plugin: MSAL keeps its token cache in this process's memory only.
    const app = new PublicClientApplication({ auth: { clientId, authority: `https://login.microsoftonline.com/${tenantId}` } });
    return new SignIn(app, graphScopes);
  }

  get user(): string | null {
    return this.account?.username ?? null;
  }

  setSharePointHost(host: string): void {
    if (!/^[a-z0-9-]+\.sharepoint\.com$/i.test(host)) throw new Error("Unexpected SharePoint host.");
    this.spHost = host;
  }

  async interactive(): Promise<string> {
    const result = await this.app.acquireTokenInteractive({
      scopes: this.graphScopes,
      openBrowser,
      successTemplate: PAGE("Signed in. You can close this tab and go back to M365 Governance."),
      errorTemplate: PAGE("Sign-in failed. Go back to M365 Governance and try again."),
    });
    this.account = result.account;
    return result.account?.username ?? "";
  }

  async signOut(): Promise<void> {
    if (this.account) await this.app.getTokenCache().removeAccount(this.account);
    this.account = null;
  }

  /** A token for the resource, from memory or a refresh. Throws when sign-in is needed. */
  token = async (resource: Resource): Promise<string> => {
    if (!this.account) throw new Error("Sign in first.");
    if (resource === "sharepoint" && !this.spHost) throw new Error("SharePoint host is not known yet.");
    const scopes = resource === "graph" ? this.graphScopes : [sharePointScope(this.spHost!)];
    const result = await this.app.acquireTokenSilent({ account: this.account, scopes });
    return result.accessToken;
  };
}
