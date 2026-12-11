import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Action } from "./fixes";
import { FIX_COMMANDS, fixScript, psCommand, psComment, psQuote, SCRIPT_COMMANDS, type ScriptInput } from "./fixScript";

const HOSTILE = "a'; Remove-Item x; $(evil)";
const TYPOGRAPHIC = "b’; Remove-Item y; $(evil)";

const action = (over: Partial<Action> = {}): Action => ({
  module: "sharepoint", level: "high", item: "Projects", address: "https://x.sharepoint.example/sites/projects",
  finding: "Anyone link", where: "/sites/projects/Shared Documents/plan.docx", change: "Remove the Anyone link.", why: "Anyone can open it.",
  command: { name: "Remove-PnPFileSharingLink", args: { FileUrl: "/sites/projects/Shared Documents/plan.docx", Identity: "perm-1" } }, ...over,
});

const input = (actions: Action[], over: Partial<ScriptInput> = {}): ScriptInput => ({
  tenantId: "00000000-0000-4000-8000-000000000000", tenantDomain: "demo-tenant.example", runId: "20261201T090000Z", builtAt: "2026-12-11T10:00:00Z", actions, ...over,
});

/** The parts of a PowerShell line outside single-quoted strings ('' and typographic quotes as PowerShell reads them). */
function outsideQuotes(line: string): string {
  let out = "";
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    const quote = /['‘’‚‛]/.test(c);
    if (inQuote && quote && /['‘’‚‛]/.test(line[i + 1] ?? "")) i++;
    else if (quote) inQuote = !inQuote;
    else if (!inQuote) out += c;
  }
  expect(inQuote, `unclosed quote in: ${line}`).toBe(false);
  return out;
}

const codeLines = (script: string) => script.split("\r\n").filter((l) => l.trim() !== "" && !l.trimStart().startsWith("#"));

describe("fix script: quoting", () => {
  it("doubles every quote character PowerShell reads as a single quote", () => {
    expect(psQuote(HOSTILE)).toBe("'a''; Remove-Item x; $(evil)'");
    expect(psQuote(TYPOGRAPHIC)).toBe("'b’’; Remove-Item y; $(evil)'");
  });

  it("keeps hostile tenant values inside quotes or comments everywhere in the script", () => {
    const hostile = action({ item: HOSTILE, address: `https://x.example/${HOSTILE}`, where: TYPOGRAPHIC, finding: `x\r\nRemove-Item z`, command: { name: "Remove-PnPFileSharingLink", args: { FileUrl: HOSTILE, Identity: TYPOGRAPHIC } } });
    const script = fixScript(input([hostile], { tenantDomain: HOSTILE, tenantId: TYPOGRAPHIC }));
    for (const line of codeLines(script)) {
      const code = outsideQuotes(line);
      expect(code).not.toMatch(/Remove-Item|\$\(evil\)/);
    }
    expect(script).not.toMatch(/\r\nRemove-Item z/);
  });

  it("writes a comment as one line", () => {
    expect(psComment("a\r\nb c")).toBe("# a  b c");
  });
});

describe("fix script: safety", () => {
  const script = fixScript(input([action(), action({ command: null, change: "Add a second owner." })]));

  it("runs every command with -WhatIf unless the script starts with -Apply", () => {
    expect(script).toContain("[switch]$Apply");
    expect(script).toContain("if ($Apply) { & $command @Arguments; return }");
    expect(script).toContain("& $command @Arguments -WhatIf; return");
    // A fix command is only ever named inside Invoke-Fix, never called on its own line.
    for (const line of codeLines(script)) {
      const code = outsideQuotes(line);
      for (const name of FIX_COMMANDS) expect(code).not.toContain(name);
    }
  });

  it("names the tenant and stops when signed in to another tenant", () => {
    expect(script).toContain("$TenantId = '00000000-0000-4000-8000-000000000000'");
    expect(script).toContain("$TenantName = 'demo-tenant.example'");
    expect(script).toMatch(/if \(\$connected -ne \$TenantId\) \{\r\n\s+throw /);
    expect(script).toContain("$ErrorActionPreference = 'Stop'");
    // The sign-in with its check comes before the site's first command.
    expect(script.indexOf("Connect-FixSite -Url 'https://x.sharepoint.example/sites/projects'")).toBeLessThan(script.indexOf("Invoke-Fix -Name"));
  });

  it("writes one entry per finding with its site in a comment", () => {
    expect(script).toContain("# Object: Projects (https://x.sharepoint.example/sites/projects)");
    expect(script.match(/^Invoke-Fix -Name /gm)).toHaveLength(1);
    expect(script.match(/^# By hand: /gm)).toHaveLength(1);
  });

  it("calls only commands on the allow-lists (rule test)", () => {
    const names = codeLines(script).flatMap((l) => outsideQuotes(l).match(/\b[A-Z][a-z]+-[A-Z][A-Za-z]+\b/g) ?? []);
    const quotedFixes = [...script.matchAll(/Invoke-Fix -Name '([^']+)'/g)].map((m) => m[1]!);
    for (const n of names) expect(SCRIPT_COMMANDS).toContain(n);
    for (const n of quotedFixes) expect(FIX_COMMANDS).toContain(n);
    expect(() => psCommand({ name: "Remove-PnPSite", args: {} })).toThrow(/Not an allowed/);
    expect(() => psCommand({ name: "Remove-PnPFileSharingLink", args: { "X; Remove-Item": "a" } })).toThrow(/Not a parameter/);
  });

  it("allows no command that removes a site, a web, a list, a file, a folder or an item", () => {
    const removes = /^(Remove|Clear|Move|Rename)-\w*(Site|Web|List|ListItem|File|Folder|Item|Drive|Tenant\w*)$/;
    expect([...FIX_COMMANDS, ...SCRIPT_COMMANDS].filter((n) => removes.test(n))).toEqual([]);
    expect(FIX_COMMANDS).toEqual(["Remove-PnPFileSharingLink", "Remove-PnPFolderSharingLink"]);
  });

  it("counts the findings, commands and changes by hand in its header", () => {
    expect(script).toContain("Findings: 2. Commands: 1. By hand: 1.");
  });
});

describe("the tool never runs the script", () => {
  const FIX_SOURCES = ["shared/fixes.ts", "shared/fixScript.ts", "shared/fixRegistry.ts", "shared/modules/sharepoint/fixes.ts"];
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) && !n.includes(".test.") ? [p] : [];
    });

  it("the fix modules start no process and no PowerShell host", () => {
    for (const f of FIX_SOURCES) {
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(/child_process|\bspawn\(|\bexecFile\(|\bexec\(|\bfork\(|Invoke-Expression|\biex\b/);
      expect(text, f).not.toMatch(/from "node:/);
    }
  });

  it("no server file imports the script or the fix tables", () => {
    for (const f of files("server")) expect(readFileSync(f, "utf8"), f).not.toMatch(/fixScript|fixRegistry|shared\/fixes"|\/fixes"/);
  });
});
