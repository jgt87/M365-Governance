import { describe, expect, it } from "vitest";
import { guests } from ".";
import { demoGuests } from "./demo";
import { guestBundle, guestDomain, type Guest } from "./model";
import { rowsForBundle } from "./rows";
import { findingsForBundle, LIMITS } from "./rules";
import { GUEST_VIEWS } from "./views";
import { NO_INVITE, NOT_AVAILABLE } from "./words";

const NOW = Date.parse("2026-12-01T09:00:00Z");
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const guest = (over: Partial<Guest> = {}): Guest => ({
  id: "g", name: "Anouk Bakker", mail: "anouk.bakker@partner.example", upn: "anouk.bakker_partner.example#EXT#@demo-tenant.example", enabled: true,
  created: ago(400), invite: "Accepted", inviteChanged: ago(399), lastSignIn: ago(5), signInKnown: true, groups: [{ id: "1", name: "Project Delta" }], groupsKnown: true, ...over,
});
const kinds = (over: Partial<Guest>) => findingsForBundle(guestBundle(guest(over)), NOW).map((f) => f.kind);
const groups = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `${i}`, name: `Group ${i}` }));

describe("guest rules", () => {
  it("gives no finding for an active guest in few groups", () => {
    expect(kinds({})).toEqual([]);
  });

  it("flags an invite not accepted after the limit, and not before", () => {
    expect(findingsForBundle(guestBundle(guest({ invite: "PendingAcceptance", inviteChanged: ago(LIMITS.pendingDays + 1), lastSignIn: null })), NOW))
      .toMatchObject([{ kind: "inviteNotAccepted", level: "low", target: "partner.example" }]);
    expect(kinds({ invite: "PendingAcceptance", inviteChanged: ago(LIMITS.pendingDays - 1), lastSignIn: null })).toEqual([]);
    // No change date: the created date counts.
    expect(kinds({ invite: "PendingAcceptance", inviteChanged: null, created: ago(LIMITS.pendingDays + 1), lastSignIn: null })).toEqual(["inviteNotAccepted"]);
  });

  it("flags a guest with no sign-in for the limit, also one that never signed in, but not a new guest", () => {
    expect(findingsForBundle(guestBundle(guest({ lastSignIn: ago(LIMITS.inactiveDays + 1) })), NOW)).toMatchObject([{ kind: "inactiveGuest", level: "medium" }]);
    expect(kinds({ lastSignIn: null })).toEqual(["inactiveGuest"]);
    expect(kinds({ lastSignIn: null, created: ago(LIMITS.inactiveDays - 1) })).toEqual([]);
    expect(kinds({ lastSignIn: null, enabled: false })).toEqual([]);
  });

  it("never calls a guest inactive when the sign-in is not known", () => {
    const unknown = guest({ lastSignIn: null, signInKnown: false });
    expect(findingsForBundle(guestBundle(unknown), NOW)).toEqual([]);
    expect(rowsForBundle(guestBundle(unknown), NOW).rows.guests[0]!.cells.lastSignIn).toBe(NOT_AVAILABLE);
    expect(guests.item(guestBundle(unknown)).readability).toBe("partial");
  });

  it("flags a guest in many groups, and never on unknown memberships", () => {
    expect(findingsForBundle(guestBundle(guest({ groups: groups(LIMITS.manyGroups) })), NOW)).toMatchObject([{ kind: "manyGroups", level: "medium", count: LIMITS.manyGroups }]);
    expect(kinds({ groups: groups(LIMITS.manyGroups - 1) })).toEqual([]);
    expect(kinds({ groups: [], groupsKnown: false })).toEqual([]);
  });

  it("shows unknown memberships as Not available, not as none", () => {
    const cells = rowsForBundle(guestBundle(guest({ groups: [], groupsKnown: false })), NOW).rows.guests[0]!.cells;
    expect([cells.groupCount, cells.groupNames]).toEqual([null, NOT_AVAILABLE]);
    const none = rowsForBundle(guestBundle(guest({ groups: [] })), NOW).rows.guests[0]!.cells;
    expect([none.groupCount, none.groupNames]).toEqual([0, null]);
  });

  it("names the invite state and the guest's domain", () => {
    const cells = (over: Partial<Guest>) => rowsForBundle(guestBundle(guest(over)), NOW).rows.guests[0]!.cells;
    expect(cells({}).invite).toBe("Accepted");
    expect(cells({ invite: "PendingAcceptance" }).invite).toBe("Not accepted");
    expect(cells({ invite: null }).invite).toBe(NO_INVITE);
    expect(guestDomain(guest({ mail: null }))).toBe("partner.example");
    expect(guestDomain(guest({ mail: null, upn: "someone@demo-tenant.example" }))).toBeNull();
  });

  it("gives every demo row a cell for each column but the scan time, and stays the same per seed", () => {
    const all = demoGuests().map((b) => rowsForBundle(b, NOW));
    for (const [v, def] of Object.entries(GUEST_VIEWS)) {
      for (const r of all.flatMap((x) => x.rows[v as keyof typeof GUEST_VIEWS])) {
        for (const c of def.columns.filter((c) => c.key !== "scanned")) expect(r.cells, `${v}.${c.key}`).toHaveProperty(c.key);
      }
    }
    expect(JSON.stringify(demoGuests())).toBe(JSON.stringify(demoGuests()));
    expect(new Set(all.flatMap((x) => x.findings.map((f) => f.kind)))).toEqual(new Set(["inactiveGuest", "manyGroups", "inviteNotAccepted"]));
    for (const b of demoGuests()) expect(guests.bundleSchema.parse(b)).toEqual(b);
  });

  it("uses only invented .example addresses in the demo", () => {
    for (const { guest: g } of demoGuests()) {
      expect(g.mail).toMatch(/\.example$/);
      expect(g.upn).toMatch(/\.example$/);
    }
  });
});
