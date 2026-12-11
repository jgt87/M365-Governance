import { describe, expect, it } from "vitest";
import { SITE_PS_NOT_CONNECTED, type SitePs } from "../../../shared/modules/sharepoint/model";
import { PS_NOT_CONNECTED } from "../../../shared/modules/tenant/words";
import { sitePsFacts } from "./sitePsFacts";

const READ: SitePs = {
  state: "read", readAt: "2026-12-01T09:00:00Z", note: null, sharing: "externalUserAndGuestSharing", tenantSharing: "externalUserSharingOnly",
  unmanagedDevices: "AllowLimitedAccess", lockState: "ReadOnly", restricted: false,
};
const texts = (ps: SitePs | undefined) => sitePsFacts(ps).slice(1).map(([, t]) => t);

describe("sitePsFacts", () => {
  it("shows the values PowerShell read, in the admin center's words", () => {
    expect(texts(READ)).toEqual(["Anyone", "New and existing guests", "Allow limited, web-only access", "Locked: read only", "No"]);
    expect(sitePsFacts(READ)[0]![1]).not.toBe("Not available");
  });

  it("shows an unknown value as Not available, never as a safe one", () => {
    expect(texts({ ...READ, sharing: null, lockState: null, restricted: null })).toEqual(["Not available", "New and existing guests", "Allow limited, web-only access", "Not available", "Not available"]);
  });

  it("says why there are no values: never read, no session, or a failed read with its reason", () => {
    expect(new Set(texts(undefined))).toEqual(new Set(["Not available"]));
    expect(new Set(texts(SITE_PS_NOT_CONNECTED))).toEqual(new Set([PS_NOT_CONNECTED]));
    const failed = { ...SITE_PS_NOT_CONNECTED, state: "notReadable" as const, note: "Site not found" };
    expect(new Set(texts(failed))).toEqual(new Set(["Not readable"]));
    expect(sitePsFacts(failed)[0]![1]).toBe("Not readable. Site not found");
  });
});
