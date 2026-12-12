import { describe, expect, it } from "vitest";
import { ALLOW_LIST, checkArgs } from "./allowList";
import { connectArgsFrom } from "./connectArgs";

const ID = "1a2b3c4d-0000-4000-8000-123456789abc";
const graphHost = async () => "fromgraph.sharepoint.com";

describe("connectArgsFrom", () => {
  it("makes the SharePoint admin address from the tenant name, without Graph", async () => {
    const args = connectArgsFrom(() => Promise.reject(new Error("no Graph")), () => ({ name: "contoso", id: null }));
    expect(await args("sharepoint")).toEqual({ Url: "https://contoso-admin.sharepoint.com" });
  });

  it("takes the SharePoint host from Graph when no tenant name is set", async () => {
    expect(await connectArgsFrom(graphHost)("sharepoint")).toEqual({ Url: "https://fromgraph-admin.sharepoint.com" });
  });

  it("gives Teams the tenant ID when it is set, and the allow-list takes it", async () => {
    const args = await connectArgsFrom(graphHost, () => ({ name: null, id: ID }))("teams");
    expect(args).toEqual({ TenantId: ID });
    expect(checkArgs(ALLOW_LIST.modules.teams.connect, args)).toEqual(args);
    expect(await connectArgsFrom(graphHost)("teams")).toEqual({});
    expect(await connectArgsFrom(graphHost, () => ({ name: "contoso", id: ID }))("exchange")).toEqual({});
  });

  it("refuses a TenantId that is not a GUID", () => {
    expect(() => checkArgs(ALLOW_LIST.modules.teams.connect, { TenantId: `${ID};Remove-Team` })).toThrow();
  });
});
