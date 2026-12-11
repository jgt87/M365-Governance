// The detailed scan of one site (GET only, D-006). A failed step marks the site "partial" and is
// recorded; it never reads as "no findings" (D-005).
import type { CollectError, Person } from "../../../shared/model";
import type { Site, SiteBundle, SiteStep } from "../../../shared/modules/sharepoint/model";
import { GRAPH as G, HttpError, type ReadOnlyClient } from "../../graph/client";
import { errorMessage } from "../collector";
import { collectBroad } from "./collectors/broad";
import { collectLabels } from "./collectors/labels";
import { collectLinks } from "./collectors/links";
import { namedLabel, siteGroup, type GroupInfo, type LabelCatalog } from "./collectors/sites";

const NO_ACCESS = new Set([401, 403, 404]);

async function probe(c: ReadOnlyClient, site: Site): Promise<{ graphId: string; title: string } | { error: string }> {
  const u = new URL(site.url);
  try {
    const r = await c.get<{ id: string; displayName?: string }>("graph", `${G}/v1.0/sites/${u.hostname}:${u.pathname.replace(/\/+$/, "") || "/"}?$select=id,displayName`);
    return { graphId: r.id, title: r.displayName || site.title };
  } catch (err) {
    if (err instanceof HttpError && NO_ACCESS.has(err.status)) return { error: "The signed-in account has no access to this site." };
    return { error: errorMessage(err) };
  }
}

async function groupOwners(c: ReadOnlyClient, groupId: string): Promise<Person[]> {
  const owners = await c.getAll<{ displayName?: string; mail?: string | null }>("graph", `${G}/v1.0/groups/${groupId}/owners?$select=displayName,mail`);
  return owners.map((o) => ({ name: o.displayName ?? "Unknown", email: o.mail ?? null }));
}

export interface ScanOptions {
  labelNames: LabelCatalog;
  /** Shared items per site whose links are read; the usage report still counts all links. */
  maxLinkItems: number;
  /** Files of a type that cannot take a label, listed per site (newest first); counts stay complete. */
  maxOtherFiles: number;
}

export interface ScanResult {
  bundle: SiteBundle;
  errors: CollectError[];
}

/** Runs each step; a failure is recorded and the scan goes on. */
class Steps {
  readonly failed: SiteStep[] = [];
  readonly errors: CollectError[] = [];
  readonly notes: string[] = [];

  constructor(private readonly siteId: string) {}

  async run<T>(name: SiteStep, fn: () => Promise<T>, use: (v: T) => void): Promise<void> {
    try {
      use(await fn());
    } catch (err) {
      this.failed.push(name);
      this.errors.push({ module: "sharepoint", itemId: this.siteId, step: name, message: errorMessage(err) });
    }
  }

  readError(): string | null {
    const parts = [...(this.failed.length ? [`Not read: ${this.failed.join(", ")}.`] : []), ...this.notes];
    return parts.join(" ") || null;
  }
}

export async function scanSite(c: ReadOnlyClient, site: Site, o: ScanOptions): Promise<ScanResult> {
  const empty = { links: [], broad: [], labels: [] };
  const p = await probe(c, site);
  if ("error" in p) return { bundle: { site: { ...site, readability: "none", readError: p.error }, ...empty }, errors: [] };
  const ref = { id: site.id, url: site.url, graphId: p.graphId };
  const steps = new Steps(site.id);
  const b: SiteBundle = { site, links: [], broad: [], labels: [] };
  let s: Site = site;
  await steps.run("groups", () => siteGroup(c, site.url), (g) => { s = withGroup(s, g, o.labelNames); });
  let owners = s.owners;
  if (s.groupId) await steps.run("owners", () => groupOwners(c, s.groupId!), (v) => { owners = v; });
  await steps.run("links", () => collectLinks(c, ref, o.maxLinkItems), (v) => {
    b.links = v.links;
    if (v.read < v.items) steps.notes.push(`Links read for ${v.read} of ${v.items} shared items (limit per site).`);
  });
  await steps.run("broad", () => collectBroad(c, ref), (v) => { b.broad = v; });
  await steps.run("labels", () => collectLabels(c, ref, o.labelNames, o.maxOtherFiles), (v) => { b.labels = [v]; });
  const partial = steps.failed.length > 0 || steps.notes.length > 0;
  b.site = { ...s, title: p.title, owners, readability: partial ? "partial" : "full", readError: steps.readError() };
  return { bundle: b, errors: steps.errors };
}

/** The site with its group's Teams link and, when the site has none, the group's label. */
export function withGroup(site: Site, g: GroupInfo | null, names: LabelCatalog): Site {
  if (!g) return { ...site, groupId: null, isTeam: false };
  const label = site.label ?? namedLabel(g.labelId, names);
  return { ...site, groupId: g.id, isTeam: g.isTeam, label };
}
