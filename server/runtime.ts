// Wires the parts for a live or demo server: sign-in, job state, runs.
import { MODULE_IDS, type ModuleId } from "../shared/model";
import type { CollectRequest } from "../shared/registry";
import { HttpStatusError, type AppDeps, type JobState, type StaticLookup } from "./app";
import { APPS_URL, registrationsFrom, type AppRegistration, type AppState, type GraphApplication } from "./auth/appRegistrations";
import { APP_LIST_SCOPE, SignIn, type AppIds } from "./auth/signin";
import { runCollection, type RunRequest } from "./collect";
import type { Config } from "./config";
import { ReadOnlyClient } from "./graph/client";
import { Throttle } from "./graph/throttle";
import { scopesFor } from "./modules/registry";
import { writeIds, writeModules } from "./settingsFile";
import { protectFolder } from "./store/dataProtection";
import { demoRuns } from "./store/demoRun";
import { MemoryRunSource, RunStore } from "./store/runStore";

const IDLE: JobState = { status: "idle", phase: "", done: 0, total: 0, startedAt: null, runId: null, error: null };

const log = (text: string) => process.stderr.write(`[m365gov] ${text}\n`);

const DEMO_OFF = "Demo mode: sign-in and collection are off.";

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
    app: () => ({ mode: cfg.clientId ? "own" : "public", clientId: cfg.clientId, tenantId: cfg.tenantId }), findApps: off, setApp: off,
  };
}

export interface LiveOptions {
  /** "NONISV|M365Governance|M365Governance/<version>": names the tool to Microsoft. */
  userAgent: string;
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
  let job: JobState = IDLE;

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
    if (job.status === "running") throw new HttpStatusError(409, "A collection run is already running.");
    const tenantId = signin.tenantId;
    if (!signin.user || !tenantId) throw new HttpStatusError(401, "Sign in first.");
    job = { ...IDLE, status: "running", phase: "Starting", startedAt: new Date().toISOString() };
    const client = new ReadOnlyClient({ fetch, token: signin.token, throttle: new Throttle(), userAgent: o.userAgent, log });
    log("run started");
    // Each new step goes to the console once, so a failed run shows the step it stopped in.
    const onProgress = (p: Omit<JobState, "status" | "startedAt" | "runId" | "error">) => {
      if (p.phase !== job.phase) log(`step: ${p.phase}`);
      job = { ...job, ...p };
    };
    const deps = { client, store, tenantId, limits: cfg.limits, setSharePointHost: (h: string) => signin.setSharePointHost(h), onProgress };
    runCollection(deps, request(r))
      .then((id) => {
        job = { ...job, status: "done", phase: "Done", runId: id };
        log(`run done: ${id}`);
      })
      .catch((err: unknown) => {
        job = { ...job, status: "failed", error: err instanceof Error ? err.message : "The run failed." };
        log(`run failed: ${job.error}`);
      });
    return job;
  };

  const appState = (): AppState => ({ mode: signin.mode, clientId: signin.ids.clientId, tenantId: signin.tenantId });

  /** The tenant's app registrations: a read with Application.Read.All, asked for at this call only. */
  const findApps = async (): Promise<AppRegistration[]> => {
    if (!signin.user) throw new HttpStatusError(401, "Sign in first.");
    const token = await signin.tokenWith([APP_LIST_SCOPE]);
    const client = new ReadOnlyClient({ fetch, token: async () => token, userAgent: o.userAgent });
    return registrationsFrom(await client.getAll<GraphApplication>("graph", APPS_URL));
  };

  /** Writes the IDs to the settings file and signs in again with them (D-023). */
  const setApp = async (clientId: string | null): Promise<AppState> => {
    if (job.status === "running") throw new HttpStatusError(409, "Wait until the collection run ends.");
    const ids: AppIds = { clientId, tenantId: signin.tenantId };
    await writeIds(cfg.settingsFile, ids);
    await signin.signOut();
    signin = await makeSignIn(ids);
    log(`app registration: ${signin.mode === "own" ? "own app registration" : "Microsoft's public app"}; written to the settings file`);
    return appState();
  };

  /**
   * Writes the modules to the settings file. A module turned on needs its read permissions, so the
   * sign-in starts again with the new scopes and the operator signs in again; turning one off does not.
   */
  const setModules = async (next: ModuleId[]): Promise<ModuleId[]> => {
    if (job.status === "running") throw new HttpStatusError(409, "Wait until the collection run ends.");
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
    ports, demo: false, modules: () => modules, setModules, runs: store, files, user: () => signin.user, job: () => job,
    resumable: () => job.status !== "running" && unfinished() !== null,
    signIn: () => signin.interactive(), cancelSignIn: () => signin.cancel(), signOut: () => signin.signOut(), startCollect,
    app: appState, findApps, setApp,
  };
}
