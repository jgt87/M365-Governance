// The PowerShell fix script (D-016), written as text for download. The tool never runs it: no
// module here starts a process or a PowerShell host (fixScript.test.ts holds it). Safety, each held
// by a test: every command runs with -WhatIf unless the script starts with -Apply; the script names
// the tenant and stops when the sign-in reaches another one; one entry per finding with its item in
// a comment; only commands on FIX_COMMANDS; none removes a site or a file; every tenant value is a
// single-quoted string with its quotes doubled, and comments hold one line only.
import type { Action, PsCommand } from "./fixes";
import { RISK_WORD } from "./words";

/** The only commands a fix may run: each removes one sharing link and leaves its file or folder. */
export const FIX_COMMANDS: readonly string[] = ["Remove-PnPFileSharingLink", "Remove-PnPFolderSharingLink"];

/** What the script itself calls around the fixes: sign-in, the tenant check and its own helpers. */
export const SCRIPT_COMMANDS: readonly string[] = ["Set-StrictMode", "Connect-PnPOnline", "Get-PnPTenantId", "Get-Command", "Write-Host", "Connect-FixSite", "Invoke-Fix"];

/** Every character PowerShell reads as a single quote: each is doubled inside a quoted string. */
const SINGLE_QUOTES = new RegExp(`['${String.fromCharCode(0x2018, 0x2019, 0x201a, 0x201b)}]`, "g");

/** The Unicode line and paragraph separators, which end a line for some readers. */
const SEPARATORS = new RegExp(`[${String.fromCharCode(0x2028, 0x2029)}]`, "g");

/** A value as a PowerShell string that stays data: single quotes, every quote character doubled. */
export function psQuote(value: string): string {
  return `'${value.replace(SINGLE_QUOTES, (q) => q + q)}'`;
}

/** Text for a comment: one line, so a value never ends the comment and starts code. */
export function psComment(text: string): string {
  return `# ${text.replace(/[\u0000-\u001f\u007f\u0085]/g, " ").replace(SEPARATORS, " ")}`;
}

const ARG_NAME = /^[A-Za-z]+$/;

/** One command line through Invoke-Fix; refuses a command that is not on FIX_COMMANDS. */
export function psCommand(c: PsCommand): string {
  if (!FIX_COMMANDS.includes(c.name)) throw new Error(`Not an allowed fix command: ${c.name}`);
  const args = Object.entries(c.args).map(([k, v]) => {
    if (!ARG_NAME.test(k)) throw new Error(`Not a parameter name: ${k}`);
    return `${k} = ${psQuote(v)}`;
  });
  return `Invoke-Fix -Name ${psQuote(c.name)} -Arguments @{ ${args.join("; ")} }`;
}

export interface ScriptInput {
  tenantId: string;
  tenantDomain: string;
  runId: string;
  /** When the script was built, ISO time. */
  builtAt: string;
  actions: Action[];
}

function header(s: ScriptInput, commands: number): string[] {
  return [
    "#Requires -Version 7.2",
    "#Requires -Modules PnP.PowerShell",
    psComment(`M365 Governance fix script, built ${s.builtAt} from run ${s.runId}.`),
    psComment(`Tenant: ${s.tenantDomain} (${s.tenantId}). Findings: ${s.actions.length}. Commands: ${commands}. By hand: ${s.actions.length - commands}.`),
    "# The tool that built this script never runs it. Read every command before you run it.",
    "# Without -Apply, every command runs with -WhatIf and changes nothing.",
    "# -Apply makes the changes. Each command removes one sharing link; no command removes a site or a file.",
    "# Needs PowerShell 7.2 or newer, the PnP.PowerShell module, and an app registration of your own",
    "# that may change SharePoint (-ClientId): the app the tool signs in with can only read.",
    "# Dry run:  .\\<this file>.ps1 -ClientId <app id>",
    "# Changes:  .\\<this file>.ps1 -ClientId <app id> -Apply",
    "[CmdletBinding()]",
    "param(",
    "  [Parameter(Mandatory = $true)][string]$ClientId,",
    "  [switch]$Apply",
    ")",
    "Set-StrictMode -Version Latest",
    "$ErrorActionPreference = 'Stop'",
    `$TenantId = ${psQuote(s.tenantId)}`,
    `$TenantName = ${psQuote(s.tenantDomain)}`,
    `$Allowed = @(${FIX_COMMANDS.map(psQuote).join(", ")})`,
  ];
}

/** The script's helpers: sign in to a site and stop on another tenant; run one allowed command. */
const HELPERS = [
  "",
  "function Connect-FixSite {",
  "  param([Parameter(Mandatory = $true)][string]$Url)",
  "  Connect-PnPOnline -Url $Url -ClientId $ClientId -Interactive",
  "  $connected = [string](Get-PnPTenantId)",
  "  if ($connected -ne $TenantId) {",
  "    throw \"Signed in to tenant $connected, not $TenantName ($TenantId). Stopped; nothing more runs.\"",
  "  }",
  "}",
  "",
  "function Invoke-Fix {",
  "  param([Parameter(Mandatory = $true)][string]$Name, [Parameter(Mandatory = $true)][hashtable]$Arguments)",
  "  if ($Allowed -notcontains $Name) { throw \"Not on the allow-list of this script: $Name. Stopped.\" }",
  "  $command = Get-Command -Name $Name -CommandType Cmdlet",
  "  if ($Apply) { & $command @Arguments; return }",
  "  if ($command.Parameters.ContainsKey('WhatIf')) { & $command @Arguments -WhatIf; return }",
  "  Write-Host \"What if: $Name would run here. Start the script with -Apply to run it.\"",
  "}",
];

const FOOTER = [
  "",
  "if (-not $Apply) { Write-Host 'Dry run: nothing was changed. Start the script with -Apply to make the changes.' }",
];

/** The entry of one finding: what and where in comments, then its command or "by hand". */
function entry(a: Action): string[] {
  return [
    psComment(`${a.finding} (${RISK_WORD[a.level]})${a.where ? `: ${a.where}` : ""}`),
    psComment(`Why: ${a.why}`),
    a.command && a.address ? psCommand(a.command) : psComment(`By hand: ${a.change}`),
  ];
}

/** The actions per item, in the order first given: one sign-in per item that has a command. */
function byItem(actions: Action[]): Action[][] {
  const groups = new Map<string, Action[]>();
  for (const a of actions) {
    const key = JSON.stringify([a.module, a.item, a.address]);
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  return [...groups.values()];
}

function section(group: Action[]): string[] {
  const first = group[0]!;
  const signIn = first.address && group.some((a) => a.command) ? [`Connect-FixSite -Url ${psQuote(first.address)}`] : [];
  return ["", psComment(`Object: ${first.item}${first.address ? ` (${first.address})` : ""}`), ...signIn, ...group.flatMap(entry)];
}

/** The whole script, CRLF line ends, for the selected findings. */
export function fixScript(s: ScriptInput): string {
  const commands = s.actions.filter((a) => a.command && a.address).length;
  const lines = [...header(s, commands), ...HELPERS, ...byItem(s.actions).flatMap(section), ...FOOTER];
  return lines.join("\r\n") + "\r\n";
}
