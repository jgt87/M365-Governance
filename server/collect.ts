// One collection run: reads the tenant (GET only, D-006) and returns a snapshot. Errors on one
// site or one step are recorded in the snapshot and mark the site "partial"; they never stop
// the run and never read as "no findings" (D-005).
import { SNAPSHOT_SCHEMA, type BroadGrant, type CollectStep, type CollectError, type LibraryLabels, type Person, type SharingLink, type Site, type Snapshot } from "../shared/model";
import { GRAPH as G, HttpError, mapPool, type ReadOnlyClient } from "./graph/client";
import { collectBroad } from "./collectors/broad";
import { collectLabels } from "./collectors/labels";
import { collectLinks } from "./collectors/links";
import { groupsBySite, labelNames, namesConcealed, reportRows, sharePointHost, siteFromReport, type GroupInfo } from "./collectors/sites";
import { snapshotId } from "./store/snapshots";


export interface Progress {
  phase: string;
  done: number;
  total: number;
}

export interface CollectDeps {
  client: ReadOnlyClient;
  tenantId: string;
  setSharePointHost: (host: string) => void;
  onProgress: (p: Progress) => void;
  now?: () => Date;
}

/** Stops a run with a message the operator can act on. */
export class RunStopped extends Error {}

interface Acc {
  links: SharingLink[];
  labels: LibraryLabels[];
  broad: BroadGrant[];
  errors: CollectError[];
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 1000);

async function optional<T>(acc: Acc, step: CollectStep, fallback: T, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    acc.errors.push({ siteId: null, step, message: message(err) });
    return fallback;
  }
}

async function probe(c: ReadOnlyClient, site: Site): Promise<{ graphId: string; title: string } | { error: string }> {
  const u = new URL(site.url);
  try {
    const r = await c.get<{ id: string; displayName?: string }>("graph", `${G}/v1.0/sites/${u.hostname}:${u.pathname.replace(/\/+$/, "") || "/"}?$select=id,displayName`);
    return { graphId: r.id, title: r.displayName || site.title };
  } catch (err) {
    if (err instanceof HttpError && (err.status === 403 || err.status === 404 || err.status === 401)) return { error: "The signed-in account has no access to this site." };
    return { error: message(err) };
  }
}

async function groupOwners(c: ReadOnlyClient, groupId: string): Promise<Person[]> {
  const owners = await c.getAll<{ displayName?: string; mail?: string | null }>("graph", `${G}/v1.0/groups/${groupId}/owners?$select=displayName,mail`);
  return owners.map((o) => ({ name: o.displayName ?? "Unknown", email: o.mail ?? null }));
}

async function detailSite(c: ReadOnlyClient, site: Site, names: Map<string, string>, acc: Acc): Promise<Site> {
  const p = await probe(c, site);
  if ("error" in p) return { ...site, readability: "none", readError: p.error };
  const ref = { id: site.id, url: site.url, graphId: p.graphId };
  const failed: CollectStep[] = [];
  const step = async <T,>(name: CollectStep, fn: () => Promise<T>, use: (v: T) => void) => {
    try {
      use(await fn());
    } catch (err) {
      failed.push(name);
      acc.errors.push({ siteId: site.id, step: name, message: message(err) });
    }
  };
  let owners = site.owners;
  if (site.groupId) await step("owners", () => groupOwners(c, site.groupId!), (v) => { owners = v; });
  await step("links", () => collectLinks(c, ref), (v) => acc.links.push(...v));
  await step("broad", () => collectBroad(c, ref), (v) => acc.broad.push(...v));
  await step("labels", () => collectLabels(c, ref, names), (v) => acc.labels.push(v));
  return { ...site, title: p.title, owners, readability: failed.length ? "partial" : "full", readError: failed.length ? `Not read: ${failed.join(", ")}.` : null };
}

export async function runCollection(deps: CollectDeps): Promise<Snapshot> {
  const now = deps.now ?? (() => new Date());
  const started = now();
  const c = deps.client;
  const acc: Acc = { links: [], labels: [], broad: [], errors: [] };
  deps.onProgress({ phase: "Checking report settings", done: 0, total: 0 });
  if (await namesConcealed(c)) {
    throw new RunStopped("The usage report hides site names. A Global Administrator can turn this off in the Microsoft 365 admin center: Settings > Org settings > Reports.");
  }
  const host = await sharePointHost(c);
  deps.setSharePointHost(host);
  const names = await optional(acc, "label names", new Map<string, string>(), () => labelNames(c));
  deps.onProgress({ phase: "Reading groups", done: 0, total: 0 });
  const groups = await optional(acc, "groups", new Map<string, GroupInfo>(), () => groupsBySite(c));
  deps.onProgress({ phase: "Reading the site list", done: 0, total: 0 });
  const base = (await reportRows(c)).map((r) => siteFromReport(r, names, groups)).filter((s): s is Site => s !== null);
  let done = 0;
  const sites = await mapPool(base, 4, async (s) => {
    const out = await detailSite(c, s, names, acc);
    deps.onProgress({ phase: "Reading sites", done: ++done, total: base.length });
    return out;
  });
  return {
    schema: SNAPSHOT_SCHEMA, id: snapshotId(started), demo: false, tenant: { id: deps.tenantId, domain: host },
    startedAt: started.toISOString(), finishedAt: now().toISOString(), sites, ...acc,
  };
}
