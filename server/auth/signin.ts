// Delegated sign-in (D-002) with MSAL Node. The token cache is a credential: it is sealed with
// DPAPI for the current Windows user and kept in the ignored data folder. Only read scopes (D-006).
import { execFile } from "node:child_process";
import path from "node:path";
import { PublicClientApplication, type AccountInfo } from "@azure/msal-node";
import { DataProtectionScope, PersistenceCachePlugin, PersistenceCreator } from "@azure/msal-node-extensions";
import type { Resource } from "../graph/client";

export const GRAPH_SCOPES = [
  "https://graph.microsoft.com/Reports.Read.All",
  "https://graph.microsoft.com/ReportSettings.Read.All",
  "https://graph.microsoft.com/Sites.Read.All",
  "https://graph.microsoft.com/Files.Read.All",
  "https://graph.microsoft.com/GroupMember.Read.All",
  "https://graph.microsoft.com/InformationProtectionPolicy.Read",
];

export const sharePointScope = (host: string) => `https://${host}/AllSites.Read`;

const PAGE = (text: string) => `<!doctype html><title>M365 Governance</title><p style="font:14px system-ui">${text}</p>`;

/** Opens the sign-in page in the default browser, without a shell. */
function openBrowser(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = execFile("rundll32", ["url.dll,FileProtocolHandler", url], (err) => (err ? reject(err) : resolve()));
    child.on("error", reject);
  });
}

export class SignIn {
  private account: AccountInfo | null = null;
  private spHost: string | null = null;

  private constructor(private readonly app: PublicClientApplication) {}

  static async create(clientId: string, tenantId: string, dataDir: string): Promise<SignIn> {
    const persistence = await PersistenceCreator.createPersistence({
      cachePath: path.join(dataDir, "token-cache.bin"),
      dataProtectionScope: DataProtectionScope.CurrentUser,
      serviceName: "m365-governance",
      accountName: "token-cache",
      usePlaintextFileOnLinux: false,
    });
    const app = new PublicClientApplication({
      auth: { clientId, authority: `https://login.microsoftonline.com/${tenantId}` },
      cache: { cachePlugin: new PersistenceCachePlugin(persistence) },
    });
    const s = new SignIn(app);
    const accounts = await app.getTokenCache().getAllAccounts();
    s.account = accounts[0] ?? null;
    return s;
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
      scopes: GRAPH_SCOPES,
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

  /** A token for the resource, from the cache or a refresh. Throws when sign-in is needed. */
  token = async (resource: Resource): Promise<string> => {
    if (!this.account) throw new Error("Sign in first.");
    if (resource === "sharepoint" && !this.spHost) throw new Error("SharePoint host is not known yet.");
    const scopes = resource === "graph" ? GRAPH_SCOPES : [sharePointScope(this.spHost!)];
    const result = await this.app.acquireTokenSilent({ account: this.account, scopes });
    return result.accessToken;
  };
}
