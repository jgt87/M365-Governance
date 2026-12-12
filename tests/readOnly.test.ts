// Rule test (D-006): the tool only reads the tenant. It reads the server source and fails when
// code could write: a network call outside the read-only client, a method other than GET, a
// write-capable scope, or one of the calls D-006 leaves out.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MODULE_IDS } from "../shared/model";
import { pendingFrom } from "../server/auth/pendingSignIn";
import { APP_LIST_SCOPE, sharePointScope } from "../server/auth/signin";
import { ReadOnlyClient } from "../server/graph/client";
import { COLLECTORS, scopesFor } from "../server/modules/registry";
import { ALLOW_LIST, allowListProblems } from "../server/powershell/allowList";

const ROOT = path.resolve(import.meta.dirname, "..");
const CLIENT = "server/graph/client.ts";

function sources(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name))
    .map((e) => path.relative(ROOT, path.join(e.parentPath, e.name)).replace(/\\/g, "/"));
}

/** Source without comments, line numbers kept, so a failure names file:line. */
function code(file: string): string[] {
  const text = readFileSync(path.join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  return text.split("\n").map((l) => l.replace(/(^|[^:"'`])\/\/.*$/, "$1"));
}

function hits(files: string[], re: RegExp): string[] {
  return files.flatMap((f) => code(f).flatMap((l, i) => (re.test(l) ? [`${f}:${i + 1}`] : [])));
}

const server = sources("server");

describe("read-only toward the tenant (D-006)", () => {
  it("calls the network only from the read-only client", () => {
    expect(hits(server.filter((f) => f !== CLIENT), /\bfetch\s*\(/)).toEqual([]);
  });

  it("makes the one other request, the sign-in cancel, only to this computer", () => {
    // What the server takes from node:http/https: the server parts, and request only in
    // pendingSignIn.ts (a form post to MSAL's own server on this computer, never the tenant).
    const clientParts = server.flatMap((f) =>
      [...code(f).join("\n").matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*"(?:node:)?https?"/g)].flatMap((m) =>
        m[1]!.split(",").map((s) => s.trim().replace(/^type\s+/, "")).filter((s) => s && !/^(createServer|Server|IncomingMessage|ServerResponse|RequestListener)$/.test(s)).map((s) => `${f}: ${s}`),
      ),
    );
    expect(clientParts).toEqual(["server/auth/pendingSignIn.ts: request"]);
    expect(hits(server, /import\s+\*\s+as\s+\w+\s+from\s+"(?:node:)?(https?|net|tls|dgram|undici)"/)).toEqual([]);
    const auth = "https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize";
    expect(pendingFrom(`${auth}?redirect_uri=${encodeURIComponent("https://contoso.sharepoint.com/x")}&state=s`)).toBeNull();
    expect(new URL(pendingFrom(`${auth}?redirect_uri=${encodeURIComponent("http://localhost:4000")}&state=s`)!.redirect).hostname).toBe("localhost");
  });

  it("the client sends GET and nothing else", () => {
    const methods = code(CLIENT).join("\n").match(/method:\s*"[A-Z]+"/g) ?? [];
    expect(methods.length).toBeGreaterThan(0);
    expect(new Set(methods)).toEqual(new Set(['method: "GET"']));
    const names = Object.getOwnPropertyNames(ReadOnlyClient.prototype);
    expect(names.filter((n) => /^(post|put|patch|delete|send[A-Z]|write|update|create)/i.test(n))).toEqual([]);
  });

  it("asks only for read permissions, in every module", () => {
    // Teams policies read only through PowerShell Get- commands (D-012, D-026): Graph gives none of them.
    const psOnly: readonly string[] = ["teams"];
    for (const m of MODULE_IDS) expect(COLLECTORS[m].graphScopes.length > 0, m).toBe(!psOnly.includes(m));
    for (const s of [...scopesFor(MODULE_IDS), sharePointScope("contoso.sharepoint.com"), APP_LIST_SCOPE]) expect(s, s).toMatch(/\.Read(\.All)?$/);
  });

  it("asks only for the scopes of the modules that are on", () => {
    // With no Graph module on, the sign-in asks only for the account's own profile (a read scope).
    expect(scopesFor([])).toEqual(["https://graph.microsoft.com/User.Read"]);
    expect(scopesFor(["sharepoint", "sharepoint"])).toEqual([...new Set(COLLECTORS.sharepoint.graphScopes)].sort());
  });

  it("never names the calls D-006 leaves out", () => {
    expect(hits(server, /extractSensitivityLabels|deltashowsharingchanges|FullControl|\.ReadWrite/)).toEqual([]);
  });
});

describe("PowerShell reads only (D-012, D-026)", () => {
  it("runs only Connect-, Disconnect- and Get- commands from the allow-list", () => {
    expect(allowListProblems(ALLOW_LIST)).toEqual([]);
  });

  it("names no PowerShell command that changes the tenant in the server code", () => {
    expect(hits(server, /\b(Set|New|Remove|Add|Grant|Revoke|Update|Enable|Disable|Invoke)-[A-Z][A-Za-z]+/)).toEqual([]);
  });

  it("starts processes only from the known places, never through a shell", () => {
    const starters = server.filter((f) => code(f).some((l) => /from\s+"(?:node:)?child_process"/.test(l)));
    expect(starters.sort()).toEqual(["server/auth/signin.ts", "server/powershell/session.ts", "server/store/dataProtection.ts"]);
    expect(hits(server, /shell:\s*true/)).toEqual([]);
  });
});
