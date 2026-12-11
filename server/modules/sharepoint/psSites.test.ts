import { describe, expect, it } from "vitest";
import { SITE_PS_NOT_CONNECTED, type Site, type SiteBundle, type SitePs } from "../../../shared/modules/sharepoint/model";
import { findingsForBundle } from "../../../shared/modules/sharepoint/rules";
import { PsError, type PsArg, type PsCommand, type PsReader } from "../../powershell/types";
import { RunDb } from "../../store/runDb";
import type { ModuleRun, Progress } from "../collector";
import { PS_NONE } from "../psNone";
import { carryOver, siteFromUrl } from "./listing";
import { mergePs, readSitesPs } from "./psSites";

const A = siteFromUrl("https://demo.sharepoint.example/sites/a");
const B = siteFromUrl("https://demo.sharepoint.example/sites/b");
const NOW = "2026-12-10T10:00:00.000Z";

/** Get-SPOSite -Identity as Windows PowerShell 5.1 writes it: enums as numbers. */
const SITE = { Url: A.url, SharingCapability: 2, ConditionalAccessPolicy: 0, LockState: "ReadOnly", RestrictedAccessControl: false, StorageUsageCurrent: 12 };
const TENANT = { SharingCapability: 1 };

/** A session that answers per command and site, or rejects with an error given as the answer. */
function session(answers: Record<string, unknown>, can = true): PsReader & { calls: [PsCommand, Record<string, PsArg> | undefined][] } {
  const calls: [PsCommand, Record<string, PsArg> | undefined][] = [];
  return {
    calls, status: () => ({ state: "connected", connected: [], why: null }), canRead: () => can,
    get: async (command, args) => {
      calls.push([command, args]);
      const answer = answers[`${command}${args?.Identity ? ` ${String(args.Identity)}` : ""}`];
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

function runWith(ps: PsReader, bundles: SiteBundle[], signal = new AbortController().signal): { m: ModuleRun; run: RunDb; progress: Progress[] } {
  const run = RunDb.create(":memory:", {
    id: "2026-12-10T100000Z", demo: false, tenantId: "t", tenantDomain: "demo.sharepoint.example", startedAt: NOW, finishedAt: null,
    state: "running", scope: "all", modules: ["sharepoint"], selected: {}, context: {},
  });
  run.putItems("sharepoint", bundles, "2026-12-01T09:00:00.000Z");
  const progress: Progress[] = [];
  const m = { run, ps, signal, now: () => new Date(NOW), onProgress: (p: Progress) => progress.push(p), limits: { parallelSites: 2 } } as unknown as ModuleRun;
  return { m, run, progress };
}

const empty = (site = A): SiteBundle => ({ site, links: [], broad: [], labels: [] });
const psOf = (run: RunDb, id: string) => (run.item("sharepoint", id)!.bundle as SiteBundle).ps;
const findingsOf = (run: RunDb, sites: Site[]) => sites.flatMap((s) => findingsForBundle(run.item("sharepoint", s.id)!.bundle as SiteBundle, Date.parse(NOW)));

describe("PowerShell site settings (D-026)", () => {
  it("reads every listed site with Get-SPOSite -Identity, with progress, and keeps the scan date", async () => {
    const s = session({ "Get-SPOTenant": TENANT, [`Get-SPOSite ${A.url}`]: SITE, [`Get-SPOSite ${B.url}`]: [{ ...SITE, LockState: "Unlock", SharingCapability: "Disabled" }] });
    const { m, run, progress } = runWith(s, [empty(A), empty(B)]);
    await readSitesPs(m, [A, B]);
    expect(s.calls).toEqual([["Get-SPOTenant", undefined], ["Get-SPOSite", { Identity: A.url }], ["Get-SPOSite", { Identity: B.url }]]);
    expect(psOf(run, A.id)).toEqual({
      state: "read", readAt: NOW, note: null, sharing: "externalUserAndGuestSharing", tenantSharing: "externalUserSharingOnly",
      unmanagedDevices: "AllowFullAccess", lockState: "ReadOnly", restricted: false,
    });
    expect(psOf(run, B.id)).toMatchObject({ sharing: "disabled", lockState: "Unlock" });
    expect(run.item("sharepoint", A.id)!.scannedAt).toBe("2026-12-01T09:00:00.000Z");
    expect(progress.at(-1)).toEqual({ phase: "PowerShell site settings", done: 2, total: 2 });
    const kinds = findingsOf(run, [A, B]).map((f) => f.kind);
    expect(kinds).toEqual(expect.arrayContaining(["siteLocked", "siteAllowsAnyone"]));
  });

  it("makes no further Get-SPOSite call once the run is stopped; the call in progress finishes and is stored", async () => {
    const C = siteFromUrl("https://demo.sharepoint.example/sites/c");
    const stop = new AbortController();
    const s = session({ "Get-SPOTenant": TENANT, [`Get-SPOSite ${A.url}`]: SITE, [`Get-SPOSite ${B.url}`]: SITE, [`Get-SPOSite ${C.url}`]: SITE });
    const get = s.get;
    s.get = async (command, args) => {
      const answer = await get(command, args);
      if (command === "Get-SPOSite") stop.abort();
      return answer;
    };
    const { m, run } = runWith(s, [empty(A), empty(B), empty(C)], stop.signal);
    // One site at a time, so the stop falls between two calls.
    m.limits.parallelSites = 1;
    await readSitesPs(m, [A, B, C]);
    expect(s.calls).toEqual([["Get-SPOTenant", undefined], ["Get-SPOSite", { Identity: A.url }]]);
    expect(psOf(run, A.id)?.state).toBe("read");
    expect(psOf(run, B.id)).toBeUndefined();
  });

  it("calls nothing without a session and marks each site not connected, with no finding", async () => {
    const s = session({}, false);
    const { m, run } = runWith(s, [empty(A)]);
    await readSitesPs(m, [A]);
    expect(s.calls).toEqual([]);
    expect(psOf(run, A.id)).toEqual(SITE_PS_NOT_CONNECTED);
    const none = runWith(PS_NONE, [empty(B)]);
    await readSitesPs(none.m, [B]);
    expect(psOf(none.run, B.id)).toEqual(SITE_PS_NOT_CONNECTED);
  });

  it("marks a site whose call fails as not readable with the reason, never a finding, and goes on", async () => {
    const s = session({ "Get-SPOTenant": TENANT, [`Get-SPOSite ${A.url}`]: new PsError("failed", "Cannot get site"), [`Get-SPOSite ${B.url}`]: "garbage" });
    const { m, run } = runWith(s, [empty(A), empty(B)]);
    await readSitesPs(m, [A, B]);
    expect(psOf(run, A.id)).toMatchObject({ state: "notReadable", note: "Cannot get site", sharing: null });
    expect(psOf(run, B.id)?.state).toBe("notReadable");
    expect(findingsOf(run, [A, B]).filter((f) => ["siteLocked", "siteAllowsAnyone", "anyoneWithoutRestriction"].includes(f.kind))).toEqual([]);
  });

  it("keeps values read before, with their own date, when this run cannot read them (D-025)", async () => {
    const earlier: SitePs = { ...SITE_PS_NOT_CONNECTED, state: "read", readAt: "2026-12-01T09:00:00.000Z", lockState: "NoAccess" };
    expect(mergePs(SITE_PS_NOT_CONNECTED, earlier)).toBe(earlier);
    expect(mergePs({ ...SITE_PS_NOT_CONNECTED, state: "notReadable", note: "x" }, earlier)).toBe(earlier);
    const fresh: SitePs = { ...earlier, readAt: NOW, lockState: "Unlock" };
    expect(mergePs(fresh, earlier)).toBe(fresh);
    const { m, run } = runWith(session({}, false), [{ ...empty(A), ps: earlier }]);
    await readSitesPs(m, [A]);
    expect(psOf(run, A.id)).toEqual(earlier);
    // The site list keeps them on a site that waits for its first scan too.
    expect(carryOver(A, { bundle: { ...empty(A), ps: earlier }, scannedAt: null }).bundle.ps).toEqual(earlier);
  });
});
