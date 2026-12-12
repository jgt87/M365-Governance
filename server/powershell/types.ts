import { MODULE_IDS, type ModuleId } from "../../shared/model";

// The contract between the PowerShell session (server/powershell/, D-026) and the modules that read
// through it. A module never starts PowerShell and never names a command outside PS_COMMANDS.

/** The PowerShell modules a session can connect, each with its own Connect- command. */
// The SharePoint entry is the server module id (shared/model.ts MODULE_IDS); the type holds it there.
export type PsModule = Extract<ModuleId, "sharepoint"> | "exchange" | "teams";
export const PS_MODULES: readonly [PsModule, ...PsModule[]] = [MODULE_IDS[0], "exchange", "teams"];

/** The read commands a module may ask for: named Get- commands only (D-012, D-026). */
export const PS_COMMANDS = [
  "Get-SPOTenant", "Get-SPOSite", "Get-EXOMailbox",
  "Get-CsTeamsClientConfiguration", "Get-CsTenantFederationConfiguration", "Get-CsTeamsMeetingPolicy", "Get-CsTeamsMessagingPolicy",
] as const;
export type PsCommand = (typeof PS_COMMANDS)[number];

/** A parameter value: plain data only, passed as data and never as script text. */
export type PsArg = string | number | boolean;

export type PsState = "off" | "starting" | "connecting" | "connected" | "failed";

/** What the dashboard shows about the session. */
export interface PsStatus {
  state: PsState;
  /** The modules that are connected, each with the account that signed in, when it is known. */
  connected: { module: PsModule; account: string | null }[];
  /** Why the session is not connected or failed, in words for the operator. */
  why: string | null;
}

/** What the Settings tab shows beside PsStatus. */
export interface PsControlStatus extends PsStatus {
  /** Per module: installed on this machine (null: not checked yet, or the check failed), the
   * command that installs it, and its own reason for the last failure. */
  modules: PsModuleStatus[];
  /** True while the server checks which modules are installed. */
  checking: boolean;
}

export interface PsModuleStatus {
  module: PsModule;
  installed: boolean | null;
  install: string;
  why: string | null;
}

/** What a module reads through. Every call resolves to parsed JSON, or rejects with a PsError. */
export interface PsReader {
  status(): PsStatus;
  /** True when the module that owns this command is connected. */
  canRead(command: PsCommand): boolean;
  get(command: PsCommand, args?: Record<string, PsArg>): Promise<unknown>;
}

/** Why a read failed: not connected, refused by the allow-list, a PowerShell error or bad output. */
export class PsError extends Error {
  constructor(
    readonly kind: "notConnected" | "refused" | "failed" | "badOutput",
    message: string,
  ) {
    super(message);
    this.name = "PsError";
  }
}

/** The words a row shows when a fact needs PowerShell and no session is connected (D-026). */
export const PS_NOT_CONNECTED = "Not readable: PowerShell not connected";
