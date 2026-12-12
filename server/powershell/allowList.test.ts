// Rule tests for the PowerShell allow-list (D-012, D-026) and the host script that keeps its own copy.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALLOW_LIST, PS_HOSTS, adminUrlFor, allowListProblems, checkArgs, commandEntry, type PsAllowList } from "./allowList";
import { HOST_ARGS, hostScriptPath } from "./session";
import { PS_COMMANDS, PS_MODULES } from "./types";

const SCRIPT = readFileSync(hostScriptPath(), "utf8");
const copy = (): PsAllowList => structuredClone(ALLOW_LIST);

/** The script's own copy of the allow-list, between its markers. */
function scriptAllowList(): unknown {
  const m = /# allow-list:begin\n\$AllowJson = @'\n([\s\S]*?)\n'@\n# allow-list:end/.exec(SCRIPT);
  expect(m, "allow-list block in psHost.ps1").not.toBeNull();
  return JSON.parse(m![1]!);
}

/** Script lines without comments and without the allow-list block. */
function scriptCode(): string[] {
  const block = SCRIPT.replace(/# allow-list:begin[\s\S]*?# allow-list:end/, "");
  return block.split("\n").map((l) => l.replace(/(^|\s)#.*$/, ""));
}

describe("PowerShell allow-list (D-026)", () => {
  it("names only Connect-, Disconnect- and Get- commands, and every command of PS_COMMANDS", () => {
    expect(allowListProblems(ALLOW_LIST)).toEqual([]);
    expect(Object.keys(ALLOW_LIST.commands).sort()).toEqual([...PS_COMMANDS].sort());
    expect(Object.keys(ALLOW_LIST.modules)).toEqual([...PS_MODULES]);
  });

  it("fails on any other verb and on any command not in PS_COMMANDS (mutation check on a copy)", () => {
    const setVerb = copy();
    setVerb.commands["Get-SPOTenant"].name = "Set-SPOTenant";
    expect(allowListProblems(setVerb).join("\n")).toMatch(/Set-SPOTenant: must be a Get- command/);
    const badConnect = copy();
    badConnect.modules.sharepoint.connect.name = "Invoke-Expression";
    expect(allowListProblems(badConnect)).toHaveLength(1);
    const badDisconnect = copy();
    badDisconnect.modules.exchange.disconnect.name = "Remove-Mailbox";
    expect(allowListProblems(badDisconnect)).toHaveLength(1);
    const extra = copy() as unknown as { commands: Record<string, unknown> };
    extra.commands["Get-Mailbox"] = { name: "Get-Mailbox", module: "exchange", select: [] };
    expect(allowListProblems(extra as unknown as PsAllowList).join("\n")).toMatch(/Get-Mailbox: not in PS_COMMANDS/);
    const missing = copy() as unknown as { commands: Record<string, unknown> };
    delete missing.commands["Get-SPOSite"];
    expect(allowListProblems(missing as unknown as PsAllowList).join("\n")).toMatch(/Get-SPOSite: missing/);
    const twoWords = copy();
    twoWords.modules.exchange.account = { name: "Get-Thing; Remove-Mailbox", property: "x" };
    expect(allowListProblems(twoWords)).toHaveLength(1);
  });

  it("checks argument names, types and values", () => {
    const site = commandEntry("Get-SPOSite");
    expect(checkArgs(site, { Identity: "https://contoso.sharepoint.com/sites/a", Limit: "All", IncludePersonalSite: false })).toBeTruthy();
    expect(() => checkArgs(site, { Limit: "all" })).toThrow(/Limit/);
    expect(() => checkArgs(site, { IncludePersonalSite: "true" })).toThrow();
    expect(() => checkArgs(commandEntry("Get-SPOTenant"), { Identity: "x" })).toThrow(/does not take/);
    expect(() => commandEntry("Set-SPOTenant")).toThrow(/not on the allow-list/);
    expect(() => commandEntry("toString")).toThrow(/not on the allow-list/);
  });

  it("makes the SharePoint admin address from the SharePoint host only", () => {
    expect(adminUrlFor("Contoso.sharepoint.com")).toBe("https://contoso-admin.sharepoint.com");
    expect(() => adminUrlFor("contoso.sharepoint.com.evil.example")).toThrow();
    expect(() => adminUrlFor("a;b.sharepoint.com")).toThrow();
  });

  it("passes the Teams reads only fixed parameters: the Global configuration and policies", () => {
    const teams = Object.values(ALLOW_LIST.commands).filter((c) => c.module === "teams");
    expect(teams.map((c) => c.name)).toEqual(["Get-CsTeamsClientConfiguration", "Get-CsTenantFederationConfiguration", "Get-CsTeamsMeetingPolicy", "Get-CsTeamsMessagingPolicy"]);
    expect(teams.every((c) => c.params === undefined)).toBe(true);
    expect(teams.map((c) => c.fixed?.Identity ?? null)).toEqual(["Global", null, "Global", "Global"]);
    expect(() => checkArgs(commandEntry("Get-CsTeamsMeetingPolicy"), { Identity: "SalesPolicy" })).toThrow(/does not take/);
    expect(ALLOW_LIST.modules.teams).toMatchObject({ import: "MicrosoftTeams", connect: { name: "Connect-MicrosoftTeams" }, disconnect: { name: "Disconnect-MicrosoftTeams" } });
  });

  it("starts Windows PowerShell for every module, so one process holds the session", () => {
    expect(new Set(Object.values(PS_HOSTS))).toEqual(new Set(["powershell.exe"]));
    expect(HOST_ARGS.at(-1)).toBe("-File");
    expect(HOST_ARGS).not.toContain("-Command");
  });
});

describe("the host script psHost.ps1", () => {
  it("holds the same allow-list as the server", () => {
    expect(scriptAllowList()).toEqual(JSON.parse(JSON.stringify(ALLOW_LIST)));
  });

  it("is ASCII only", () => {
    expect(SCRIPT).not.toMatch(/[^\x00-\x7f]/);
  });

  it("builds no script text from data and runs no other cmdlet", () => {
    const code = scriptCode();
    const hits = (re: RegExp) => code.flatMap((l, i) => (re.test(l) ? [`${i + 1}: ${l.trim()}`] : []));
    expect(hits(/Invoke-Expression|\biex\b|\[scriptblock\]|ScriptBlock\]::Create|Add-Type|\.InvokeCommand|NewScriptBlock|Start-Process|Invoke-Command/i)).toEqual([]);
    // The one call operator runs a command object from Get-Command, with splatted values.
    expect(hits(/&\s*\$/)).toEqual([expect.stringMatching(/return & \$command @Splat$/)]);
    const own = new Set([...SCRIPT.matchAll(/^function ([A-Za-z]+-[A-Za-z]+)/gm)].map((m) => m[1]!));
    const builtins = new Set(["Set-StrictMode", "ConvertFrom-Json", "ConvertTo-Json", "Import-Module", "Get-Command", "Select-Object", "Write-Output", "Get-Module", "Sort-Object"]);
    const named = new Set(code.flatMap((l) => [...l.matchAll(/\b([A-Z][a-z]+-[A-Z][A-Za-z]+)\b/g)].map((m) => m[1]!)));
    expect([...named].filter((n) => !own.has(n) && !builtins.has(n))).toEqual([]);
    expect([...own].filter((n) => /^(Set|New|Remove|Invoke|Add|Update|Enable|Disable|Grant|Revoke|Start|Stop|Clear)-/.test(n))).toEqual([]);
  });
});
