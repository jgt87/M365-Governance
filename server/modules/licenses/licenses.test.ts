import { describe, expect, it } from "vitest";
import { fakeFetch } from "../../../tests/helpers/fakeFetch";
import { ReadOnlyClient } from "../../graph/client";
import { licenseUser, readActivity, readProducts, readUsers } from ".";

const G = "https://graph.microsoft.com";
const SKUS = `${G}/v1.0/subscribedSkus?$select=skuId,skuPartNumber,capabilityStatus,consumedUnits,appliesTo,prepaidUnits`;
const FIELDS = "id,displayName,userPrincipalName,accountEnabled,userType,assignedLicenses";
const WITH_SIGNIN = `${G}/v1.0/users?$select=${FIELDS},signInActivity&$top=500`;
const WITHOUT = `${G}/v1.0/users?$select=${FIELDS}&$top=999`;
const REPORT = `${G}/beta/reports/getOffice365ActiveUserDetail(period='D180')?$format=application/json`;

const client = (f: ReturnType<typeof fakeFetch>) => new ReadOnlyClient({ fetch: f.fetch, token: async () => "t", maxTries: 1 });
const user = { id: "u1", displayName: "Ada Verhoef", userPrincipalName: "Ada@demo-tenant.example", accountEnabled: true, userType: "Member", assignedLicenses: [{ skuId: "s1" }] };

describe("licenses collector", () => {
  it("reads products with bought, assigned and state", async () => {
    const f = fakeFetch({ [SKUS]: [{ status: 200, body: { value: [{ skuId: "s1", skuPartNumber: "SPE_E3", capabilityStatus: "Warning", consumedUnits: 4, appliesTo: "User", prepaidUnits: { enabled: 0, warning: 10, suspended: 0 } }] } }] });
    expect(await readProducts(client(f))).toEqual([{ id: "s1", name: "SPE_E3", title: "Microsoft 365 E3", status: "Warning", enabled: 0, warning: 10, suspended: 0, assigned: 4, appliesTo: "User" }]);
    expect(f.calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("reads users without sign-in when the tenant refuses it, and says so", async () => {
    const f = fakeFetch({ [WITH_SIGNIN]: [{ status: 403, body: { error: { message: "needs P1" } } }], [WITHOUT]: [{ status: 200, body: { value: [user] } }] });
    const r = await readUsers(client(f));
    expect(r.signInKnown).toBe(false);
    expect(r.users.map((u) => u.id)).toEqual(["u1"]);
  });

  it("does not hide other errors as missing sign-in", async () => {
    const f = fakeFetch({ [WITH_SIGNIN]: [{ status: 401, body: {} }] });
    await expect(readUsers(client(f))).rejects.toThrow();
  });

  it("takes the latest activity of any service, by sign-in name in lower case", async () => {
    const f = fakeFetch({ [REPORT]: [{ status: 200, body: { value: [
      { userPrincipalName: "ada@demo-tenant.example", exchangeLastActivityDate: "2026-10-01", teamsLastActivityDate: "2026-11-20", oneDriveLastActivityDate: "" },
      { userPrincipalName: "bram@demo-tenant.example" },
    ] } }] });
    const a = await readActivity(client(f));
    expect([...a]).toEqual([["ada@demo-tenant.example", "2026-11-20"], ["bram@demo-tenant.example", null]]);
  });

  it("marks activity unknown for a user the report does not list, never as no activity", () => {
    const names = new Map([["s1", "Microsoft 365 E3"]]);
    const listed = licenseUser(user, names, new Map([["ada@demo-tenant.example", "2026-11-20"]]), false);
    expect(listed).toMatchObject({ products: ["Microsoft 365 E3"], lastActivity: "2026-11-20", activityKnown: true, signInKnown: false });
    expect(licenseUser(user, names, new Map(), true)).toMatchObject({ lastActivity: null, activityKnown: false });
    expect(licenseUser(user, names, null, true).activityKnown).toBe(false);
  });
});
