import { describe, expect, it } from "vitest";
import { fakeFetch, type FakeResponse } from "../../../tests/helpers/fakeFetch";
import { ReadOnlyClient } from "../../graph/client";
import type { CollectError } from "../../../shared/model";
import { onedrive } from "../../../shared/modules/onedrive";
import type { OneDriveBundle } from "../../../shared/modules/onedrive/model";
import type { ModuleRun } from "../collector";
import { CONCEALED_NOTE, onedriveCollector, REPORT_REFUSED, toOneDrive } from ".";
import { readDirectory, USERS_URL } from "./owners";
import { REPORT_CSV, REPORT_JSON, reportRows, rowFromCsv } from "./report";

const SETTINGS = "https://graph.microsoft.com/v1.0/admin/reportSettings";
const URL_A = "https://demo-tenant-my.sharepoint.example/personal/noor_visser_demo-tenant_example";
const HEADER = "Report Refresh Date,Site URL,Owner Display Name,Is Deleted,Last Activity Date,File Count,Active File Count,Storage Used (Byte),Storage Allocated (Byte),Owner Principal Name,Report Period";
const csv = (...lines: string[]) => [HEADER, ...lines].join("\n");
const LINE_A = `2026-12-10,${URL_A}/,Noor Visser,False,2026-12-01,120,10,2048,1099511627776,noor.visser@demo-tenant.example,180`;
const user = (upn: string, over: object = {}) => ({ id: upn, userPrincipalName: upn, accountEnabled: true, userType: "Member", ...over });

const client = (f: ReturnType<typeof fakeFetch>) => new ReadOnlyClient({ fetch: f.fetch, token: async () => "t", maxTries: 1, sleep: async () => {} });

/** The run file's two calls the collector makes, recorded; readability as the module's item() gives it. */
function moduleRun(f: ReturnType<typeof fakeFetch>, signal = new AbortController().signal) {
  const items: OneDriveBundle[] = [];
  const errors: CollectError[] = [];
  const run = {
    putItems: (module: string, bundles: OneDriveBundle[]) => (module === "onedrive" ? items.push(...bundles) : 0),
    addErrors: (list: CollectError[]) => errors.push(...list),
    itemCount: () => items.length,
    partial: () => items.filter((b) => onedrive.item(b).readability === "partial").length,
    errors,
    items,
  };
  const m = { client: client(f), run, signal, now: () => new Date("2026-12-12T08:00:00Z"), onProgress: () => {}, limits: { parallelSites: 2 } } as unknown as ModuleRun;
  return { m, run };
}

const routes = (report: FakeResponse, users: FakeResponse, concealed = false) => ({
  [REPORT_CSV]: [report], [SETTINGS]: [{ status: 200, body: { displayConcealedNames: concealed } }], [USERS_URL]: [users],
});

describe("OneDrive collector", () => {
  it("reads the report as one file and maps every field; an empty cell is unknown, not zero", async () => {
    const f = fakeFetch({ [REPORT_CSV]: [{ status: 200, text: csv(LINE_A, `2026-12-10,${URL_A}2,Tom de Wit,,,,,,,tom.dewit@demo-tenant.example,180`) }] });
    const rows = await reportRows(client(f));
    expect(rows[0]).toEqual({ siteUrl: `${URL_A}/`, ownerDisplayName: "Noor Visser", ownerPrincipalName: "noor.visser@demo-tenant.example", isDeleted: false, lastActivityDate: "2026-12-01", fileCount: 120, activeFileCount: 10, storageUsedInBytes: 2048, storageAllocatedInBytes: 1099511627776 });
    expect(rows[1]).toMatchObject({ isDeleted: null, fileCount: null, storageUsedInBytes: null, lastActivityDate: null });
    expect(f.calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("reads the JSON pages when the file fails, but not after a refusal", async () => {
    const page = { siteUrl: URL_A, ownerPrincipalName: "noor.visser@demo-tenant.example", isDeleted: false, fileCount: 3, storageUsedInBytes: 9, storageAllocatedInBytes: 10 };
    const f = fakeFetch({ [REPORT_CSV]: [{ status: 400, body: { error: { message: "bad" } } }], [REPORT_JSON]: [{ status: 200, body: { value: [page] } }] });
    expect(await reportRows(client(f))).toMatchObject([{ fileCount: 3 }]);
    const refused = fakeFetch({ [REPORT_CSV]: [{ status: 403, body: { error: { message: "no" } } }] });
    await expect(reportRows(client(refused))).rejects.toThrow();
    expect(refused.calls.map((c) => c.url)).toEqual([REPORT_CSV]);
  });

  it("matches owners by sign-in name in one user list: enabled, disabled, guest, not found", async () => {
    const f = fakeFetch({ [USERS_URL]: [{ status: 200, body: { value: [user("Noor.Visser@demo-tenant.example", { accountEnabled: false }), user("g_partner.example#EXT#@demo-tenant.example", { userType: "Guest" })] } }] });
    const { directory } = await readDirectory(client(f));
    const row = (upn: string) => rowFromCsv({ "Site URL": URL_A, "Owner Principal Name": upn, "File Count": "4" });
    expect(toOneDrive(row("noor.visser@demo-tenant.example"), false, directory)).toMatchObject({ lookup: "matched", enabled: false, guest: false, id: URL_A.toLowerCase() });
    expect(toOneDrive(row("g_partner.example#EXT#@demo-tenant.example"), false, directory)).toMatchObject({ lookup: "matched", guest: true });
    expect(toOneDrive(row("gone@demo-tenant.example"), false, directory)).toMatchObject({ lookup: "notFound", enabled: null });
    expect(toOneDrive(row("noor.visser@demo-tenant.example"), false, null)).toMatchObject({ lookup: "notRead" });
    expect(toOneDrive(rowFromCsv({}), false, directory)).toBeNull();
  });

  it("never matches a concealed owner, by the setting or by a hashed name", () => {
    const hashed = rowFromCsv({ "Site URL": "7E3A0F", "Owner Principal Name": "5F1D7A84DB00D2C3B5A2", "Owner Display Name": "8C9B" });
    const directory = new Map([["5f1d7a84db00d2c3b5a2", { enabled: false, guest: false }]]);
    expect(toOneDrive(hashed, false, directory)).toMatchObject({ lookup: "concealed", ownerName: null, ownerUpn: null, url: null, enabled: null });
    const plain = rowFromCsv({ "Site URL": URL_A, "Owner Principal Name": "noor.visser@demo-tenant.example" });
    expect(toOneDrive(plain, true, directory)).toMatchObject({ lookup: "concealed", ownerUpn: null, url: URL_A });
  });

  it("stores every OneDrive with run notes, and reads no user list when every name is concealed", async () => {
    const hidden = `2026-12-10,7E3A0F,8C9B,False,2026-12-01,1,0,5,10,5F1D7A84DB00D2C3B5A2,180`;
    const f = fakeFetch(routes({ status: 200, text: csv(hidden) }, { status: 200, body: { value: [] } }, true));
    const { m, run } = moduleRun(f);
    await onedriveCollector.list(m);
    expect(run.itemCount()).toBe(1);
    expect(f.calls.some((c) => c.url === USERS_URL)).toBe(false);
    expect([run.partial(), run.errors.map((e) => e.message)]).toEqual([1, [CONCEALED_NOTE]]);
    expect(JSON.stringify(run.items)).not.toContain("5F1D7A84");
  });

  it("names the owner list refusal and shows owners as not read", async () => {
    const f = fakeFetch(routes({ status: 200, text: csv(LINE_A) }, { status: 403, body: { error: { message: "no" } } }));
    const { m, run } = moduleRun(f);
    await onedriveCollector.list(m);
    expect([run.itemCount(), run.partial()]).toEqual([1, 1]);
    expect(run.errors.map((e) => e.message)).toEqual([expect.stringMatching(/User\.Read\.All/)]);
  });

  it("marks the module not readable on a refused report, stores nothing and does not stop the run", async () => {
    const f = fakeFetch({ [REPORT_CSV]: [{ status: 403, body: { error: { message: "no" } } }] });
    const { m, run } = moduleRun(f);
    await onedriveCollector.list(m);
    expect(run.itemCount()).toBe(0);
    expect(run.errors.map((e) => e.message)).toEqual([REPORT_REFUSED]);
    expect(REPORT_REFUSED).toMatch(/Reports\.Read\.All/);
  });

  it("stores nothing when the run was stopped", async () => {
    const stop = new AbortController();
    stop.abort();
    const f = fakeFetch(routes({ status: 200, text: csv(LINE_A) }, { status: 200, body: { value: [] } }));
    const { m, run } = moduleRun(f, stop.signal);
    await onedriveCollector.list(m);
    expect(run.itemCount()).toBe(0);
  });

  it("asks only for read scopes", () => {
    expect(onedriveCollector.graphScopes.every((s) => /\.Read(\.All)?$/.test(s))).toBe(true);
  });
});
