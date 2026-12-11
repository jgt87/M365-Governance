import { describe, expect, it } from "vitest";
import { fakeFetch } from "../../../tests/helpers/fakeFetch";
import { ReadOnlyClient } from "../../graph/client";
import { guestListUrl, guestNotes, memberOfUrl, readGroups, readGuests, toGuest } from ".";

const client = (f: ReturnType<typeof fakeFetch>) => new ReadOnlyClient({ fetch: f.fetch, token: async () => "t", maxTries: 1 });
const raw = {
  id: "g1", displayName: "Anouk Bakker", mail: "anouk.bakker@partner.example", userPrincipalName: "anouk.bakker_partner.example#EXT#@demo-tenant.example",
  accountEnabled: true, createdDateTime: "2026-01-10T08:00:00Z", externalUserState: "PendingAcceptance", externalUserStateChangeDateTime: "2026-01-10T08:00:00Z",
  signInActivity: { lastSuccessfulSignInDateTime: "2026-11-30T08:00:00Z" },
};

describe("guests collector", () => {
  it("lists guests only, with sign-in, by a GET with the guest filter", async () => {
    const f = fakeFetch({ [guestListUrl(500, true)]: [{ status: 200, body: { value: [raw] } }] });
    const r = await readGuests(client(f));
    expect([r.signInKnown, r.note, r.guests.map((g) => g.id)]).toEqual([true, null, ["g1"]]);
    expect(f.calls.every((c) => c.method === "GET")).toBe(true);
    expect(decodeURIComponent(f.calls[0]!.url)).toContain("$filter=userType eq 'Guest'");
  });

  it("reads guests without sign-in when the tenant refuses it (no P1 or no AuditLog.Read.All)", async () => {
    const f = fakeFetch({ [guestListUrl(500, true)]: [{ status: 403, body: { error: { message: "needs P1" } } }], [guestListUrl(999, false)]: [{ status: 200, body: { value: [raw] } }] });
    const r = await readGuests(client(f));
    expect([r.signInKnown, r.note]).toEqual([false, null]);
    expect(toGuest(r.guests[0]!, r.signInKnown, [])).toMatchObject({ signInKnown: false, lastSignIn: "2026-11-30T08:00:00Z" });
    expect(guestNotes(false, null, [])[0]!.message).toMatch(/AuditLog\.Read\.All and Entra ID P1/);
  });

  it("starts the list again with smaller pages after a 5xx, then reads without sign-in and says why", async () => {
    const busy = { status: 500, body: { error: { message: "The continuation cannot be processed currently" } } };
    const f = fakeFetch({ [guestListUrl(500, true)]: [busy], [guestListUrl(100, true)]: [busy], [guestListUrl(999, false)]: [{ status: 200, body: { value: [raw] } }] });
    const r = await readGuests(client(f));
    expect(r.signInKnown).toBe(false);
    expect(r.note).toMatch(/continuation cannot be processed/);
  });

  it("does not hide other errors as missing sign-in", async () => {
    const f = fakeFetch({ [guestListUrl(500, true)]: [{ status: 401, body: {} }] });
    await expect(readGuests(client(f))).rejects.toThrow();
  });

  it("keeps groups only from memberOf, and gives null when memberships cannot be read", async () => {
    const ok = fakeFetch({ [memberOfUrl("g1")]: [{ status: 200, body: { value: [
      { "@odata.type": "#microsoft.graph.group", id: "grp1", displayName: "Project Delta" },
      { "@odata.type": "#microsoft.graph.directoryRole", id: "role1", displayName: "Guest Inviter" },
    ] } }] });
    expect(await readGroups(client(ok), "g1")).toEqual([{ id: "grp1", name: "Project Delta" }]);
    expect(ok.calls.every((c) => c.method === "GET")).toBe(true);
    const refused = fakeFetch({ [memberOfUrl("g1")]: [{ status: 403, body: { error: { message: "no" } } }] });
    expect(await readGroups(client(refused), "g1")).toBeNull();
  });

  it("maps a Graph guest, with unknown memberships and an unknown invite state", () => {
    const g = toGuest({ ...raw, externalUserState: "SomethingNew" }, true, null);
    expect(g).toMatchObject({ id: "g1", invite: null, groups: [], groupsKnown: false, signInKnown: true, created: "2026-01-10T08:00:00Z" });
    expect(toGuest(raw, true, [])).toMatchObject({ invite: "PendingAcceptance", groupsKnown: true });
    expect(guestNotes(true, null, [g])[0]!.message).toMatch(/1 of 1 guests/);
    expect(guestNotes(true, null, [])).toEqual([]);
  });
});
