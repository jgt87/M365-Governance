// The PowerShell session (D-026): the server starts PowerShell on the first "Connect PowerShell",
// with an argument list and no shell, and keeps it open while the tool runs. The module's own
// Connect- command shows Microsoft's sign-in, where the operator picks the account; the session
// lives in that process only. One process per PowerShell program (PS_HOSTS); reads go through the
// allow-list here and again in the script. The dashboard's token never reaches PowerShell.
import { spawn as nodeSpawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { ALLOW_LIST, PS_HOSTS, checkArgs, commandEntry, installCommand } from "./allowList";
import { HostProcess, type PsChild } from "./hostProcess";
import { TOKEN_FILE_CHECK, type TokenFileCheck } from "./tokenFiles";
import { PS_MODULES, PS_NOT_CONNECTED, PsError, type PsArg, type PsCommand, type PsControlStatus, type PsModule, type PsReader, type PsStatus } from "./types";

export type PsSpawn = (exe: string, args: string[]) => PsChild;

/** What the dashboard can ask of the session, beside the reads. */
export interface PsControl extends PsReader {
  /** Starts the module's sign-in and returns at once; status() follows it. */
  connect(module: PsModule): Promise<PsControlStatus>;
  disconnect(module: PsModule): Promise<PsControlStatus>;
  /** Starts the check of which modules are installed and returns at once; status() follows it. */
  check(): Promise<PsControlStatus>;
  status(): PsControlStatus;
  /** Ends every PowerShell process (the server stops). */
  stop(): void;
}

export interface PsSessionOptions {
  /** The Connect- arguments the server fills in, such as the SharePoint admin address. */
  connectArgs: (module: PsModule) => Promise<Record<string, PsArg>>;
  spawn?: PsSpawn;
  scriptPath?: string;
  hosts?: Record<PsModule, string>;
  timeouts?: { connect: number; get: number };
  tokenFileCheck?: Record<PsModule, TokenFileCheck | null>;
}

const MINUTE = 60_000;
export const PS_TIMEOUTS = { connect: 5 * MINUTE, get: 2 * MINUTE };
const SCRIPT = "psHost.ps1";

/** The host script: beside this file in the source, in tools/ beside server.mjs in the package. */
export function hostScriptPath(here = path.dirname(fileURLToPath(import.meta.url))): string {
  const candidates = [path.join(here, SCRIPT), path.join(here, `tools/${SCRIPT}`)];
  return candidates.find((p) => existsSync(p)) ?? candidates[0]!;
}

/**
 * Starts PowerShell with an argument list and no shell. windowsHide false: the process may show
 * windows, so the module's sign-in window appears; standard input and output stay pipes. The child
 * shares the server's console and ends with the server. PSModulePath is left out, so each
 * PowerShell program builds its own module path (a pwsh path breaks Windows PowerShell's modules).
 */
export function spawnHost(script: string): PsSpawn {
  return (exe, args) => {
    const env = { ...process.env };
    delete env.PSModulePath;
    return nodeSpawn(exe, [...args, script], { shell: false, windowsHide: false, stdio: ["pipe", "pipe", "pipe"], env });
  };
}

export const HOST_ARGS = ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"];

type ModState = { state: "off" | "connecting" | "connected" | "failed"; account: string | null; why: string | null };
const OFF: ModState = { state: "off", account: null, why: null };

const rowsSchema = z.array(z.record(z.string(), z.unknown()));
const connectSchema = z.object({ account: z.string().max(400).nullable().optional() }).nullable();
const modulesSchema = z.array(z.object({ module: z.string().max(40), name: z.string().max(200), version: z.string().max(100).nullable() }));

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : "PowerShell failed.");
/** The words Import-Module gives for a module that is not installed. */
const NOT_INSTALLED = /was not loaded because no valid module file was found/i;

/** Whether the module check lists the module with a version; null when it does not list it. */
function installedIn(list: z.infer<typeof modulesSchema>, module: PsModule): boolean | null {
  const row = list.find((r) => r.module === module && r.name === ALLOW_LIST.modules[module].import);
  return row ? row.version !== null : null;
}

export class PsSession implements PsControl {
  private readonly hosts = new Map<string, HostProcess>();
  private readonly mods = Object.fromEntries(PS_MODULES.map((m) => [m, OFF])) as Record<PsModule, ModState>;
  /** Per module: installed on this machine; null until a check says. */
  private readonly installed = Object.fromEntries(PS_MODULES.map((m) => [m, null])) as Record<PsModule, boolean | null>;
  private checking: Promise<void> | null = null;
  private readonly spawn: PsSpawn;
  private readonly timeouts: { connect: number; get: number };

  constructor(private readonly o: PsSessionOptions) {
    this.spawn = o.spawn ?? spawnHost(o.scriptPath ?? hostScriptPath());
    this.timeouts = o.timeouts ?? PS_TIMEOUTS;
  }

  status(): PsControlStatus {
    const all = PS_MODULES.map((m) => ({ module: m, ...this.mods[m] }));
    const connected = all.filter((m) => m.state === "connected").map((m) => ({ module: m.module, account: m.account }));
    const why = all.find((m) => m.why)?.why ?? null;
    const modules = all.map((m) => ({ module: m.module, installed: this.installed[m.module], install: installCommand(m.module), why: m.why }));
    return { state: this.overall(), connected, why, modules, checking: this.checking !== null };
  }

  async check(): Promise<PsControlStatus> {
    this.checking ??= this.readModules().finally(() => {
      this.checking = null;
    });
    return this.status();
  }

  canRead(command: PsCommand): boolean {
    return this.mods[commandEntry(command).module].state === "connected";
  }

  async get(command: PsCommand, args: Record<string, PsArg> = {}): Promise<unknown> {
    const entry = commandEntry(command);
    const checked = checkArgs(entry, args);
    if (this.mods[entry.module].state !== "connected") throw new PsError("notConnected", PS_NOT_CONNECTED);
    const data = await this.host(entry.module).request({ op: "get", command, args: checked }, this.timeouts.get);
    const rows = rowsSchema.safeParse(data);
    if (!rows.success) throw new PsError("badOutput", `${command} returned output in an unexpected form.`);
    return rows.data;
  }

  async connect(module: PsModule): Promise<PsControlStatus> {
    const s = this.mods[module].state;
    if (s !== "connecting" && s !== "connected") {
      this.mods[module] = { state: "connecting", account: null, why: null };
      void this.signIn(module);
    }
    return this.status();
  }

  async disconnect(module: PsModule): Promise<PsControlStatus> {
    if (this.mods[module].state !== "connected") return this.status();
    try {
      await this.host(module).request({ op: "disconnect", module }, this.timeouts.get);
      this.mods[module] = OFF;
    } catch (err) {
      this.mods[module] = { ...OFF, why: messageOf(err) };
    }
    return this.status();
  }

  stop(): void {
    for (const h of this.hosts.values()) h.stop();
    this.hosts.clear();
  }

  private async signIn(module: PsModule): Promise<void> {
    try {
      const args = checkArgs(ALLOW_LIST.modules[module].connect, await this.o.connectArgs(module));
      const data = connectSchema.safeParse(await this.host(module).request({ op: "connect", module, args }, this.timeouts.connect));
      if (!data.success) throw new PsError("badOutput", "The sign-in returned output in an unexpected form.");
      await this.checkTokenFile(module);
      this.installed[module] = true;
      if (this.mods[module].state === "connecting") this.mods[module] = { state: "connected", account: data.data?.account ?? null, why: null };
    } catch (err) {
      const why = messageOf(err);
      if (NOT_INSTALLED.test(why)) this.installed[module] = false;
      this.mods[module] = { state: "failed", account: null, why };
    }
  }

  /** Asks each PowerShell program which allow-list modules it has installed (Get-Module -ListAvailable). */
  private async readModules(): Promise<void> {
    const hosts = this.o.hosts ?? PS_HOSTS;
    for (const exe of new Set(PS_MODULES.map((m) => hosts[m]))) {
      const mods = PS_MODULES.filter((m) => hosts[m] === exe);
      try {
        const data = modulesSchema.safeParse(await this.host(mods[0]!).request({ op: "modules" }, this.timeouts.get));
        if (!data.success) throw new PsError("badOutput", "The module check returned output in an unexpected form.");
        for (const m of mods) this.installed[m] = installedIn(data.data, m);
      } catch {
        for (const m of mods) this.installed[m] = null;
      }
    }
  }

  /** A module that left a token file is disconnected and refused (D-009). */
  private async checkTokenFile(module: PsModule): Promise<void> {
    const check = (this.o.tokenFileCheck ?? TOKEN_FILE_CHECK)[module];
    const file = check ? await check() : null;
    if (!file) return;
    await this.host(module).request({ op: "disconnect", module }, this.timeouts.get).catch(() => undefined);
    throw new PsError("refused", `The ${module} PowerShell module keeps a sign-in token on disk, so it is left out.`);
  }

  /** The running process for the module's PowerShell program; started on first use. */
  private host(module: PsModule): HostProcess {
    const exe = (this.o.hosts ?? PS_HOSTS)[module];
    const running = this.hosts.get(exe);
    if (running && !running.closed) return running;
    const h = new HostProcess(this.spawn(exe, HOST_ARGS), (why) => this.lost(exe, why));
    this.hosts.set(exe, h);
    return h;
  }

  /** The process ended: its modules are no longer connected. */
  private lost(exe: string, why: string): void {
    const hosts = this.o.hosts ?? PS_HOSTS;
    for (const m of PS_MODULES) {
      if (hosts[m] === exe && this.mods[m].state === "connected") this.mods[m] = { ...OFF, why };
    }
  }

  private overall(): PsStatus["state"] {
    const states = PS_MODULES.map((m) => this.mods[m].state);
    if (states.includes("connecting")) return this.anyStarting() ? "starting" : "connecting";
    if (states.includes("connected")) return "connected";
    return states.includes("failed") ? "failed" : "off";
  }

  private anyStarting(): boolean {
    const hosts = this.o.hosts ?? PS_HOSTS;
    return PS_MODULES.some((m) => this.mods[m].state === "connecting" && !this.hosts.get(hosts[m])?.ready);
  }
}
