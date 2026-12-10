// One collection run (D-007) over the modules that are on, written to one run file as it goes:
// 1. each module checks what it needs (report settings, hosts);
// 2. each module lists its items (layer 1), keeping earlier results that still hold;
// 3. each module scans the items still waiting (layer 2), or only the items the operator named.
// A run that stops (closed window, crash) is continued in its own file by the next start.
// GET only (D-006); an item that cannot be read is marked, never shown as safe (D-005).
import type { ModuleId } from "../shared/model";
import type { Collector, ModuleEnv, Progress, RunLimits } from "./modules/collector";
import { COLLECTORS } from "./modules/registry";
import type { RunDb, RunMeta } from "./store/runDb";
import { runId } from "./store/runStore";

export { RunStopped, type Progress, type RunLimits } from "./modules/collector";

export interface RunStoreLike {
  create(meta: RunMeta): RunDb;
  previous(tenantId: string, exceptId: string): RunDb | null;
}

export interface CollectDeps extends Omit<ModuleEnv, "now"> {
  store: RunStoreLike;
  tenantId: string;
  limits: RunLimits;
  onProgress: (p: Progress) => void;
  now?: () => Date;
  /** The collectors; tests pass fakes. */
  collectors?: Record<ModuleId, Collector>;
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

/** Starts or continues a run; returns its id when it is done. */
export async function runCollection(deps: CollectDeps, request: RunRequest): Promise<string> {
  const env: ModuleEnv = { ...deps, now: deps.now ?? (() => new Date()) };
  const collectors = deps.collectors ?? COLLECTORS;
  const modules = request.kind === "continue" ? request.run.meta().modules : request.modules;
  const prepared = await prepareAll(deps, env, modules);
  let run: RunDb;
  if (request.kind === "continue") {
    run = request.run;
    run.setMeta({ state: "running" });
  } else {
    run = deps.store.create(newMeta(deps, env, request, prepared));
  }
  const meta = run.meta();
  const previous = deps.store.previous(deps.tenantId, meta.id);
  const part = (m: ModuleId) => ({ ...env, run, previous, selected: meta.scope === "selected" ? (meta.selected[m] ?? []) : null, context: prepared.get(m)!.context });
  try {
    if (request.kind !== "continue") for (const m of modules) await collectors[m].list(part(m));
    for (const m of modules) await collectors[m].scan(part(m));
  } catch (err) {
    run.setMeta({ state: "stopped" });
    throw err;
  }
  run.setMeta({ state: "done", finishedAt: env.now().toISOString() });
  return meta.id;
}
