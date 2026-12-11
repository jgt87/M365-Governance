// Wires the parts for a live or demo server: sign-in, job state, runs.
import type { ModuleId } from "../shared/model";
import type { CollectRequest } from "../shared/registry";
import { HttpStatusError, type AppDeps, type JobState, type StaticLookup } from "./app";
import { SignIn } from "./auth/signin";
import { runCollection, type RunRequest } from "./collect";
import type { Config } from "./config";
import { ReadOnlyClient } from "./graph/client";
import { Throttle } from "./graph/throttle";
import { scopesFor } from "./modules/registry";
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
  return {
    ports, demo: true, modules: cfg.modules, runs: new MemoryRunSource(...demoRuns(cfg.demoSites)), files, user: () => null, job: () => IDLE,
    resumable: () => false, signIn: off, signOut: off,
    startCollect: () => { throw new HttpStatusError(409, DEMO_OFF); },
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
  const signin = await SignIn.create(cfg.clientId!, cfg.tenantId!, cfg.dataDir, scopesFor(cfg.modules), log);
  let job: JobState = IDLE;

  const request = (r: CollectRequest): RunRequest => {
    if (r.selected) {
      const named = Object.keys(r.selected) as ModuleId[];
      return { kind: "selected", modules: r.modules ?? named, selected: r.selected };
    }
    const open = store.unfinished();
    if (open && open.meta().modules.every((m) => cfg.modules.includes(m))) return { kind: "continue", run: open };
    return { kind: "all", modules: r.modules ?? cfg.modules };
  };

  const startCollect = (r: CollectRequest): JobState => {
    if (job.status === "running") throw new HttpStatusError(409, "A collection run is already running.");
    if (!signin.user) throw new HttpStatusError(401, "Sign in first.");
    job = { ...IDLE, status: "running", phase: "Starting", startedAt: new Date().toISOString() };
    const client = new ReadOnlyClient({ fetch, token: signin.token, throttle: new Throttle(), userAgent: o.userAgent });
    const deps = { client, store, tenantId: cfg.tenantId!, limits: cfg.limits, setSharePointHost: (h: string) => signin.setSharePointHost(h), onProgress: (p: Omit<JobState, "status" | "startedAt" | "runId" | "error">) => { job = { ...job, ...p }; } };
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

  return {
    ports, demo: false, modules: cfg.modules, runs: store, files, user: () => signin.user, job: () => job,
    resumable: () => job.status !== "running" && store.unfinished() !== null,
    signIn: () => signin.interactive(), signOut: () => signin.signOut(), startCollect,
  };
}
