// One collection run (D-007) over the modules that are on, written to one run file as it goes:
// 1. each module checks what it needs (report settings, hosts);
// 2. each module lists its items (layer 1), keeping earlier results that still hold;
// 3. each module scans the items still waiting (layer 2), or only the items the operator named.
// A run that stops (closed window, crash) is continued in its own file by the next start.
// GET only (D-006); an item that cannot be read is marked, never shown as safe (D-005).
import type { ModuleId } from "../shared/model";
import type { Collector, ModuleEnv, ModuleRun, Progress, RunLimits } from "./modules/collector";
import { PS_NONE } from "./modules/psNone";
import { COLLECTORS } from "./modules/registry";
import type { PsReader } from "./powershell/types";
import type { RunDb, RunMeta } from "./store/runDb";
import { runId } from "./store/runStore";

export { RunStopped, type Progress, type RunLimits } from "./modules/collector";

export interface RunStoreLike {
  create(meta: RunMeta): RunDb;
  previous(tenantId: string, exceptId: string): RunDb | null;
}

export interface CollectDeps extends Omit<ModuleEnv, "now" | "ps" | "signal"> {
  /** Aborted when the operator stops the run; without one the run cannot be stopped. */
  signal?: AbortSignal;
  store: RunStoreLike;
  tenantId: string;
  limits: RunLimits;
  onProgress: (p: Progress) => void;
  now?: () => Date;
  /** The PowerShell session (D-026); without one each PowerShell fact shows "not connected". */
  ps?: PsReader;
  /** The collectors; tests pass fakes. */
  collectors?: Record<ModuleId, Collector>;
  /** Receives the run file once it exists, to write the failed requests to (RequestLog). */
  requestLog?: { attach(run: RunDb): void };
}

/** What to read: every item of the modules, the items the operator named, or a stopped run. */
export type RunRequest =
  | { kind: "all"; modules: ModuleId[] }
  | { kind: "selected"; modules: ModuleId[]; selected: Partial<Record<ModuleId, string[]>> }
  | { kind: "continue"; run: RunDb };

type Prepared = Map<ModuleId, { context: Record<string, string>; tenantDomain: string | null }>;

async function prepareAll(deps: CollectDeps, env: ModuleEnv, modules: ModuleId[]): Promise<Prepared> {
  const out: Prepared = new Map();
  for (const m of modules) out.set(m, await (deps.collectors ?? COLLECTORS)[m].prepare(env));
  return out;
}

function newMeta(deps: CollectDeps, env: ModuleEnv, request: Exclude<RunRequest, { kind: "continue" }>, prepared: Prepared): RunMeta {
  const started = env.now();
  const collectors = deps.collectors ?? COLLECTORS;
  const selected: RunMeta["selected"] = {};
  if (request.kind === "selected") for (const [m, raw] of Object.entries(request.selected) as [ModuleId, string[]][]) selected[m] = collectors[m].selectionKeys(raw);
  const domain = [...prepared.values()].map((p) => p.tenantDomain).find((d) => d) ?? deps.tenantId;
  return {
    id: runId(started), demo: false, tenantId: deps.tenantId, tenantDomain: domain, startedAt: started.toISOString(), finishedAt: null,
    state: "running", scope: request.kind, modules: request.modules, selected, context: Object.fromEntries([...prepared].map(([m, p]) => [m, p.context])),
  };
}

/**
 * A new run starts as a copy of the run before it, so it is never smaller than that run, also when
 * it stops or fails; what it lists or scans replaces the copy (RunDb.carryForward).
 */
function startFrom(deps: CollectDeps, run: RunDb, previous: RunDb | null, modules: ModuleId[]): void {
  if (!previous) return;
  for (const m of modules) {
    deps.onProgress({ phase: "Keeping the earlier results", done: 0, total: 0 });
    run.carryForward(m, previous);
  }
}

/** The run file: the stopped run again, or a new one. */
function openRun(deps: CollectDeps, env: ModuleEnv, request: RunRequest, prepared: Prepared): RunDb {
  if (request.kind !== "continue") return deps.store.create(newMeta(deps, env, request, prepared));
  request.run.setMeta({ state: "running" });
  return request.run;
}

/** What every module gets: the clock, the PowerShell session or one that is not connected (D-026), and the stop signal. */
const envOf = (deps: CollectDeps): ModuleEnv => ({ ...deps, now: deps.now ?? (() => new Date()), ps: deps.ps ?? PS_NONE, signal: deps.signal ?? new AbortController().signal });

type Layer = "list" | "scan";

/**
 * Layer 1 of every module, then layer 2 (a continued run: layer 2 only). Returns false when the
 * operator stopped the run: no further module or layer starts, and the module in progress takes no new item.
 */
async function runLayers(env: ModuleEnv, collectors: Record<ModuleId, Collector>, layers: Layer[], modules: ModuleId[], part: (m: ModuleId) => ModuleRun): Promise<boolean> {
  for (const layer of layers) {
    for (const m of modules) {
      if (env.signal.aborted) return false;
      await collectors[m][layer](part(m));
    }
  }
  return !env.signal.aborted;
}

/** Starts or continues a run; returns its id when it is done or the operator stopped it. */
export async function runCollection(deps: CollectDeps, request: RunRequest): Promise<string> {
  const env = envOf(deps);
  const collectors = deps.collectors ?? COLLECTORS;
  const modules = request.kind === "continue" ? request.run.meta().modules : request.modules;
  const prepared = await prepareAll(deps, env, modules);
  const run = openRun(deps, env, request, prepared);
  deps.requestLog?.attach(run);
  const meta = run.meta();
  const previous = deps.store.previous(deps.tenantId, meta.id);
  if (request.kind !== "continue") startFrom(deps, run, previous, modules);
  const part = (m: ModuleId): ModuleRun => ({ ...env, run, previous, selected: meta.scope === "selected" ? (meta.selected[m] ?? []) : null, context: prepared.get(m)!.context });
  let finished: boolean;
  try {
    finished = await runLayers(env, collectors, request.kind === "continue" ? ["scan"] : ["list", "scan"], modules, part);
  } catch (err) {
    run.setMeta({ state: "stopped" });
    throw err;
  }
  // Stopped by the operator: "stopped", so the next collection continues it in this file.
  run.setMeta(finished ? { state: "done", finishedAt: env.now().toISOString() } : { state: "stopped" });
  return meta.id;
}
