// Wires the parts for a live or demo server: sign-in, job state, runs.
import { MODULE_IDS, type ModuleId } from "../shared/model";
import type { CollectRequest } from "../shared/registry";
import { normalTenant, tenantSwitched, type Tenant } from "../shared/tenant";
import { HttpStatusError, type AppDeps, type JobState, type StaticLookup } from "./app";
import { APPS_URL, registrationsFrom, type AppRegistration, type AppState, type GraphApplication } from "./auth/appRegistrations";
import { APP_LIST_SCOPE, SignIn, type AppIds } from "./auth/signin";
import { runCollection, type CollectDeps, type Progress, type RunRequest } from "./collect";
import type { Config } from "./config";
import { ReadOnlyClient } from "./graph/client";
import { COLLECTORS } from "./modules/registry";
import { runProbes, type ProbeResult } from "./probe";
import { sharePointHost } from "./modules/sharepoint/collectors/sites";
import { connectArgsFrom } from "./powershell/connectArgs";
import { demoPsSession } from "./powershell/demoSession";
import { PsSession } from "./powershell/session";
import { RequestLog } from "./store/requestLog";
import { Throttle } from "./graph/throttle";
import { scopesFor } from "./modules/registry";
import { writeIds, writeModules, writeStoragePrice, writeTenant } from "./settingsFile";
import { storagePriceDeps } from "./storagePriceSetting";
import { protectFolder } from "./store/dataProtection";
import { demoRuns } from "./store/demoRun";
import { MemoryRunSource, RunStore } from "./store/runStore";
import { tenantRuns } from "./store/tenantRuns";

const IDLE: JobState = { status: "idle", phase: "", done: 0, total: 0, startedAt: null, runId: null, error: null };

const log = (text: string) => process.stderr.write(`[m365gov] ${text}\n`);

const DEMO_OFF = "Demo mode: sign-in and collection are off.";

/** The job's phase while a stopped run lets its calls in progress finish, and after it ended. */
const STOPPING = "Stopping";
const STOPPED = "Stopped";

function demoDeps(cfg: Config, ports: number[], files: StaticLookup): AppDeps {
  const off = async (): Promise<never> => {
    throw new HttpStatusError(409, DEMO_OFF);
  };
  // design: the demo tenant holds every module, so all start on; a change stays in memory and
  // never reaches the settings file.
  let modules: ModuleId[] = [...MODULE_IDS];
  return {
    ports, demo: true, modules: () => modules, setModules: async (m) => (modules = m), runs: new MemoryRunSource(...demoRuns(cfg.demoSites)), files, user: () => null, job: () => IDLE,
    resumable: () => false, signIn: off, cancelSignIn: off, signOut: off,
    startCollect: () => { throw new HttpStatusError(409, DEMO_OFF); },
    // Demo mode never runs a collection, so there is none to stop.
    stopCollect: () => false,
    app: () => ({ mode: cfg.clientId ? "own" : "public", clientId: cfg.clientId, tenantId: cfg.tenantId }), findApps: off, setApp: off, probe: off,
    tenant: () => ({ name: cfg.tenantName, id: cfg.tenantId }), setTenant: off,
    ...storagePriceDeps(cfg.storagePrice),
    powershell: demoPsSession(),
  };
}

/** The tenant's app registrations: a read with Application.Read.All, asked for at this call only. */
async function findApps(signin: SignIn, o: LiveOptions): Promise<AppRegistration[]> {
  if (!signin.user) throw new HttpStatusError(401, "Sign in first.");
  const token = await signin.tokenWith([APP_LIST_SCOPE]);
  const client = new ReadOnlyClient({ fetch, token: async () => token, userAgent: o.userAgent });
  return registrationsFrom(await client.getAll<GraphApplication>("graph", APPS_URL));
}

/** The other list sources, first page each; the result and the log have no names (server/probe.ts). */
async function probeSources(signin: SignIn, modules: ModuleId[], o: LiveOptions): Promise<ProbeResult[]> {
  if (!signin.user) throw new HttpStatusError(401, "Sign in first.");
  const client = new ReadOnlyClient({ fetch, token: signin.token, userAgent: o.userAgent, log });
  const results = await runProbes(client, modules, COLLECTORS);
  for (const r of results) log(`probe ${r.module}, ${r.name}: ${r.status ?? "no answer"}${r.count === null ? "" : `, ${r.count} on the first page${r.more ? ", more pages" : ""}`}`);
  return results;
}

export interface LiveOptions {
  /** "NONISV|M365Governance|M365Governance/<version>": names the tool to Microsoft. */
  userAgent: string;
}

/**
 * The PowerShell session (D-026): the reader a run reads PowerShell facts through (PsReader), and the
 * SharePoint host it connects with: kept from the last run, else read from Graph's root site with the
 * dashboard's sign-in. forgetHost: the sign-in changed, so the tenant may have changed.
 */
function livePowerShell(signin: () => SignIn, o: LiveOptions, tenant: () => Tenant) {
  let spHost: string | null = null;
  const rememberHost = (h: string): string => {
    signin().setSharePointHost(h);
    spHost = h;
    return h;
  };
  const knownHost = async (): Promise<string> => {
    if (spHost) return spHost;
    const s = signin();
    if (!s.user) throw new HttpStatusError(401, "Sign in to the dashboard first: the SharePoint admin address comes from the tenant.");
    return rememberHost(await sharePointHost(new ReadOnlyClient({ fetch, token: s.token, userAgent: o.userAgent, log })));
  };
  const powershell = new PsSession({ connectArgs: connectArgsFrom(knownHost, tenant) });
  process.once("exit", () => powershell.stop());
  return { powershell, rememberHost, forgetHost: () => void (spHost = null) };
}

/**
 * Settings, Tenant (D-027): the tenant name and ID, written to the settings file. A different tenant
 * ID switches tenant (the caller signs out and ends PowerShell) and, like a new name, makes the
 * SharePoint host be found again, so nothing of the tenant left behind stays in use; its run files
 * stay on disk and show again after a switch back.
 */
class TenantSetting {
  current: Tenant;

  constructor(private readonly cfg: Config) {
    this.current = { name: cfg.tenantName, id: cfg.tenantId };
  }

  async set(next: Tenant, on: { running: boolean; switchTo: (id: string | null) => Promise<void>; forgetHost: () => void }): Promise<{ tenant: Tenant; switched: boolean }> {
    if (on.running) throw new HttpStatusError(409, "Wait until the collection run ends.");
    const t = normalTenant(next);
    await writeTenant(this.cfg.settingsFile, t);
    const switched = tenantSwitched(this.current, t);
    const renamed = t.name !== this.current.name;
    this.current = t;
    if (switched) await on.switchTo(t.id);
    if (switched || renamed) on.forgetHost();
    log(`tenant: written to the settings file${switched ? "; signed out, sign in to the new tenant" : ""}`);
    return { tenant: t, switched };
  }
}

/** The collection job: its state for the status poll, and the stop of the run that is running. */
class CollectJob {
  state: JobState = IDLE;
  /** Aborted by stop(); null when no run is running. */
  private stopper: AbortController | null = null;

  get running(): boolean {
    return this.state.status === "running";
  }

  /** Starts the run in the background; the state follows its progress and its end. */
  start(deps: Omit<CollectDeps, "onProgress" | "signal">, request: RunRequest): JobState {
    this.state = { ...IDLE, status: "running", phase: "Starting", startedAt: new Date().toISOString() };
    log("run started");
    const controller = new AbortController();
    const signal = controller.signal;
    this.stopper = controller;
    // Each new step goes to the console once, so a failed run shows the step it stopped in. Once
    // stopped, the phase stays "Stopping" while the calls in progress finish.
    const onProgress = (p: Progress) => {
      if (p.phase !== this.state.phase && !signal.aborted) log(`step: ${p.phase}`);
      this.state = { ...this.state, ...p, ...(signal.aborted ? { phase: STOPPING } : {}) };
    };
    runCollection({ ...deps, onProgress, signal }, request)
      .then((id) => this.ended(id, signal.aborted), (err: unknown) => this.failed(err))
      .finally(() => void (this.stopper = null));
    return this.state;
  }

  /** Stops the running collection after the calls in progress; false when no run is running. */
  stop(): boolean {
    if (!this.running || !this.stopper) return false;
    if (!this.stopper.signal.aborted) log("run stopping");
    this.stopper.abort();
    this.state = { ...this.state, phase: STOPPING };
    return true;
  }

  /** Done, or stopped by the operator: the run file then says "stopped" and the next collection continues it. */
  private ended(id: string, stopped: boolean): void {
    this.state = { ...this.state, status: "done", phase: stopped ? STOPPED : "Done", runId: id };
    log(`run ${this.state.phase.toLowerCase()}: ${id}`);
  }

  private failed(err: unknown): void {
    this.state = { ...this.state, status: "failed", error: err instanceof Error ? err.message : "The run failed." };
    log(`run failed: ${this.state.error}`);
  }
}

export async function createDeps(cfg: Config, ports: number[], files: StaticLookup, o: LiveOptions): Promise<AppDeps> {
  if (cfg.demo) return demoDeps(cfg, ports, files);
  // Before any run file is opened: encrypt the data folder, or stop (D-010).
  await protectFolder(cfg.dataDir);
  const store = new RunStore(`${cfg.dataDir}/runs`);
  let modules = cfg.modules;
  const makeSignIn = (ids: AppIds) => SignIn.create(ids, cfg.dataDir, scopesFor(modules), log);
  let signin = await makeSignIn({ clientId: cfg.clientId, tenantId: cfg.tenantId });
  if (signin.mode === "public") log("no app registration set: signing in with Microsoft's public app (Settings, App registration)");
  const job = new CollectJob();

  const tenant = new TenantSetting(cfg);
  const ps = livePowerShell(() => signin, o, () => tenant.current);
  /** The tenant whose runs show: the one set in Settings, Tenant, else the signed-in one (D-027). */
  const currentTenant = (): string | null => tenant.current.id ?? signin.tenantId;

  /** The stopped run to continue: only one of the signed-in tenant, so a run never mixes tenants. */
  const unfinished = () => {
    const open = store.unfinished();
    return open && open.meta().tenantId === signin.tenantId ? open : null;
  };

  const request = (r: CollectRequest): RunRequest => {
    if (r.selected) {
      const named = Object.keys(r.selected) as ModuleId[];
      return { kind: "selected", modules: r.modules ?? named, selected: r.selected };
    }
    const open = unfinished();
    if (open && open.meta().modules.every((m) => modules.includes(m))) return { kind: "continue", run: open };
    return { kind: "all", modules: r.modules ?? modules };
  };

  const startCollect = (r: CollectRequest): JobState => {
    if (job.running) throw new HttpStatusError(409, "A collection run is already running.");
    const tenantId = signin.tenantId;
    if (!signin.user || !tenantId) throw new HttpStatusError(401, "Sign in first.");
    const requestLog = new RequestLog();
    const client = new ReadOnlyClient({ fetch, token: signin.token, throttle: new Throttle(), userAgent: o.userAgent, log, onRequest: requestLog.record });
    const deps = { client, requestLog, store, tenantId, limits: cfg.limits, setSharePointHost: (h: string) => void ps.rememberHost(h), ps: ps.powershell };
    return job.start(deps, request(r));
  };

  const appState = (): AppState => ({ mode: signin.mode, clientId: signin.ids.clientId, tenantId: signin.tenantId });

  /** Writes the IDs to the settings file and signs in again with them (D-023). */
  const setApp = async (clientId: string | null): Promise<AppState> => {
    if (job.running) throw new HttpStatusError(409, "Wait until the collection run ends.");
    const ids: AppIds = { clientId, tenantId: signin.tenantId };
    await writeIds(cfg.settingsFile, ids);
    await signin.signOut();
    signin = await makeSignIn(ids);
    ps.forgetHost();
    log(`app registration: ${signin.mode === "own" ? "own app registration" : "Microsoft's public app"}; written to the settings file`);
    return appState();
  };

  /** A switch of tenant: sign out, a new sign-in to that tenant, every PowerShell session ended. */
  const switchTo = async (id: string | null) => {
    await signin.signOut();
    signin = await makeSignIn({ clientId: signin.ids.clientId, tenantId: id });
    ps.powershell.stop();
  };
  const setTenant = (next: Tenant) => tenant.set(next, { running: job.running, switchTo, forgetHost: ps.forgetHost });

  /**
   * Writes the modules to the settings file. A module turned on needs its read permissions, so the
   * sign-in starts again with the new scopes and the operator signs in again; turning one off does not.
   */
  const setModules = async (next: ModuleId[]): Promise<ModuleId[]> => {
    if (job.running) throw new HttpStatusError(409, "Wait until the collection run ends.");
    await writeModules(cfg.settingsFile, next);
    const added = next.some((m) => !modules.includes(m));
    modules = next;
    if (added) {
      await signin.signOut();
      signin = await makeSignIn(signin.ids);
    }
    log(`modules on: ${modules.join(", ")}; written to the settings file${added ? "; sign in again" : ""}`);
    return modules;
  };

  return {
    ports, demo: false, modules: () => modules, setModules, runs: tenantRuns(store, currentTenant), files, user: () => signin.user, job: () => job.state,
    resumable: () => !job.running && unfinished() !== null,
    signIn: () => signin.interactive(), cancelSignIn: () => signin.cancel(), signOut: () => signin.signOut(), startCollect, stopCollect: () => job.stop(),
    app: appState, findApps: () => findApps(signin, o), setApp, probe: () => probeSources(signin, modules, o),
    tenant: () => tenant.current, setTenant,
    ...storagePriceDeps(cfg.storagePrice, (p) => writeStoragePrice(cfg.settingsFile, p)),
    powershell: ps.powershell,
  };
}
