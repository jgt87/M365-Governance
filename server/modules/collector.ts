// What a module gives the run (server/collect.ts): the read scopes it needs, its checks before a
// run, and its two layers (D-007). A module reads only through the ReadOnlyClient (D-006) and
// writes only to the run file it is given.
import type { ModuleId } from "../../shared/model";
import { mapPool, type ReadOnlyClient } from "../graph/client";
import type { PsReader } from "../powershell/types";
import type { RunDb } from "../store/runDb";

export interface Progress {
  phase: string;
  done: number;
  total: number;
}

export interface RunLimits {
  /** Items scanned in detail per run and module; the rest wait for the next run. */
  sitesPerRun: number;
  /** Shared items per site whose links are read. */
  linkItemsPerSite: number;
  /** Files of a type that cannot take a label, listed per site (counts stay complete). */
  otherFilesPerSite: number;
  /** Items scanned at once (requests are limited again by the throttle). */
  parallelSites: number;
}

/** What a module needs before a run and in it, apart from the run file. */
export interface ModuleEnv {
  client: ReadOnlyClient;
  limits: RunLimits;
  onProgress: (p: Progress) => void;
  now: () => Date;
  /** The SharePoint REST host, for tokens of that resource (the client's "sharepoint"). */
  setSharePointHost: (host: string) => void;
  /** PowerShell Get- reads (D-026); without a session every read rejects as "not connected". */
  ps: PsReader;
  /** Aborted when the operator stops the run: take no new item; calls already running may finish. */
  signal: AbortSignal;
}

/** One module's part of one run. */
export interface ModuleRun extends ModuleEnv {
  run: RunDb;
  /** The newest earlier run of the tenant: the source of results that still hold. */
  previous: RunDb | null;
  /** The items the operator named (the module's keys), or null for every item. */
  selected: string[] | null;
  /** What prepare() returned. */
  context: Record<string, string>;
}

/** Stops a run with a message the operator can act on. */
export class RunStopped extends Error {}

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 1000);

/**
 * Runs `fn` over `items`, up to `limit` at a time, until the run is stopped: after the stop no new
 * item starts and the calls already running finish. Returns null when the run was stopped, so a
 * module never stores a part of its list as if it were the whole.
 */
export async function eachUntilStopped<T, R>(signal: AbortSignal, items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[] | null> {
  const out = await mapPool(items, limit, async (item) => (signal.aborted ? null : { value: await fn(item) }));
  return signal.aborted ? null : out.map((r) => r!.value);
}

export interface Collector {
  id: ModuleId;
  /** Microsoft Graph scopes, full URIs; read only (D-006, tests/readOnly.test.ts). Sign-in asks
   *  for the scopes of the modules that are on, and no others. */
  graphScopes: readonly string[];
  /** The operator's names for items (addresses) as the module stores them. */
  selectionKeys(raw: string[]): string[];
  /** Checks and values a run needs; a run that cannot go on throws RunStopped. */
  prepare(env: ModuleEnv): Promise<{ context: Record<string, string>; tenantDomain: string | null }>;
  /** Layer 1: every item, cheaply, with earlier results kept where they hold. */
  list(m: ModuleRun): Promise<void>;
  /** Layer 2: the detailed scan of the items still waiting. */
  scan(m: ModuleRun): Promise<void>;
  /** Other sources of the item list, to test before the module uses them (server/probe.ts): GET, first page only. */
  probes?: readonly ListProbe[];
}

/** A Graph list address whose first page answers whether the signed-in account may read it. */
export interface ListProbe {
  name: string;
  url: string;
}
