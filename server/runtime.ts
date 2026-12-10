// Wires the parts for a live or demo server: sign-in, job state, snapshot source.
import { demoSnapshot } from "../shared/demoSnapshot";
import { summarize } from "../shared/model";
import { HttpStatusError, type AppDeps, type JobState, type SnapshotSource, type StaticLookup } from "./app";
import { SignIn } from "./auth/signin";
import { runCollection } from "./collect";
import type { Config } from "./config";
import { ReadOnlyClient } from "./graph/client";
import { SnapshotStore } from "./store/snapshots";

const IDLE: JobState = { status: "idle", phase: "", done: 0, total: 0, startedAt: null, snapshotId: null, error: null };

const log = (text: string) => process.stderr.write(`[m365gov] ${text}\n`);

export function demoSource(): SnapshotSource {
  const snap = demoSnapshot();
  return {
    list: async () => ({ items: [summarize(snap)], unreadable: [] }),
    read: async (id) => {
      if (id !== snap.id) throw new HttpStatusError(404, "No such snapshot.");
      return snap;
    },
  };
}

function demoDeps(ports: number[], files: StaticLookup): AppDeps {
  const off = async (): Promise<never> => {
    throw new HttpStatusError(409, "Demo mode: sign-in and collection are off.");
  };
  return {
    ports, demo: true, snapshots: demoSource(), files, user: () => null, job: () => IDLE, signIn: off, signOut: off,
    startCollect: () => { throw new HttpStatusError(409, "Demo mode: sign-in and collection are off."); },
  };
}

export async function createDeps(cfg: Config, ports: number[], files: StaticLookup): Promise<AppDeps> {
  if (cfg.demo) return demoDeps(ports, files);
  const store = new SnapshotStore(`${cfg.dataDir}/snapshots`);
  const signin = await SignIn.create(cfg.clientId!, cfg.tenantId!, cfg.dataDir);
  let job: JobState = IDLE;
  const startCollect = (): JobState => {
    if (job.status === "running") throw new HttpStatusError(409, "A collection run is already running.");
    if (!signin.user) throw new HttpStatusError(401, "Sign in first.");
    job = { ...IDLE, status: "running", phase: "Starting", startedAt: new Date().toISOString() };
    const client = new ReadOnlyClient({ fetch, token: signin.token });
    runCollection({ client, tenantId: cfg.tenantId!, setSharePointHost: (h) => signin.setSharePointHost(h), onProgress: (p) => { job = { ...job, ...p }; } })
      .then(async (snap) => {
        await store.save(snap);
        job = { ...job, status: "done", phase: "Done", snapshotId: snap.id };
        log(`run done: ${snap.sites.length} sites, ${snap.errors.length} errors`);
      })
      .catch((err: unknown) => {
        job = { ...job, status: "failed", error: err instanceof Error ? err.message : "The run failed." };
        log(`run failed: ${job.error}`);
      });
    return job;
  };
  return {
    ports, demo: false, snapshots: store, files, user: () => signin.user, job: () => job,
    signIn: () => signin.interactive(), signOut: () => signin.signOut(), startCollect,
  };
}
