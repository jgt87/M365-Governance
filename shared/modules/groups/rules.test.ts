import { describe, expect, it } from "vitest";
import { groups } from ".";
import { demoGroups } from "./demo";
import { groupBundle, type Group } from "./model";
import { rowsForBundle } from "./rows";
import { findingsForBundle, LIMITS, RULES } from "./rules";
import { GROUP_VIEWS } from "./views";
import { NOT_AVAILABLE } from "./words";

const NOW = Date.parse("2026-12-01T09:00:00Z");
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const group = (over: Partial<Group> = {}): Group => ({
  id: "g", name: "Project Delta", mail: "project.delta@demo-tenant.example", visibility: "Private", team: true, created: ago(400),
  owners: ["Noor Visser", "Tom de Wit"], ownerCount: 2, ownersKnown: true, memberCount: 12, guests: [], guestCount: 0, membersKnown: true,
  lastActivity: ago(5), activityKnown: true, ...over,
});
const kinds = (over: Partial<Group>) => findingsForBundle(groupBundle(group(over)), NOW).map((f) => f.kind);
const cells = (over: Partial<Group>) => rowsForBundle(groupBundle(group(over)), NOW).rows.groups[0]!.cells;

describe("group rules", () => {
  it("gives no finding for a private, active group with two owners", () => {
    expect(kinds({})).toEqual([]);
  });

  it("flags a group without owner as high and with one owner as low, never on unknown owners", () => {
    expect(findingsForBundle(groupBundle(group({ owners: [], ownerCount: 0 })), NOW)).toMatchObject([{ kind: "noOwner", level: "high", target: "project.delta@demo-tenant.example" }]);
    expect(findingsForBundle(groupBundle(group({ owners: ["Noor Visser"], ownerCount: 1 })), NOW)).toMatchObject([{ kind: "oneOwner", level: "low", count: 1 }]);
    expect(kinds({ owners: [], ownerCount: 0, ownersKnown: false })).toEqual([]);
  });

  it("flags a public group, and a public group with guests once, as medium", () => {
    expect(kinds({ visibility: "Public" })).toEqual(["publicGroup"]);
    expect(findingsForBundle(groupBundle(group({ visibility: "Public", guests: ["Anouk Bakker"], guestCount: 1 })), NOW))
      .toMatchObject([{ kind: "publicWithGuests", level: "medium", count: 1 }]);
    expect(kinds({ visibility: "Private", guests: ["Anouk Bakker"], guestCount: 1 })).toEqual([]);
    expect(kinds({ visibility: null })).toEqual([]);
  });

  it("flags a group with no activity for the limit, also one with none recorded, but not a new group", () => {
    expect(findingsForBundle(groupBundle(group({ lastActivity: ago(LIMITS.inactiveDays + 1) })), NOW)).toMatchObject([{ kind: "inactiveGroup", level: "medium" }]);
    expect(kinds({ lastActivity: ago(LIMITS.inactiveDays - 1) })).toEqual([]);
    expect(kinds({ lastActivity: null })).toEqual(["inactiveGroup"]);
    expect(kinds({ lastActivity: null, created: ago(LIMITS.inactiveDays - 1) })).toEqual([]);
  });

  it("never calls a group inactive when the activity is not known, and shows it as Not available", () => {
    expect(kinds({ lastActivity: null, activityKnown: false })).toEqual([]);
    expect(cells({ lastActivity: null, activityKnown: false }).lastActive).toBe(NOT_AVAILABLE);
    expect(groups.item(groupBundle(group({ activityKnown: false }))).readability).toBe("partial");
    expect(groups.item(groupBundle(group())).readability).toBe("full");
  });

  it("shows unknown owners and members as Not available, not as zero", () => {
    const c = cells({ owners: [], ownerCount: 0, ownersKnown: false, membersKnown: false, memberCount: 0, guestCount: 0 });
    expect([c.ownerCount, c.ownerNames, c.memberCount, c.guestCount, c.guestNames]).toEqual(Array(5).fill(NOT_AVAILABLE));
    const none = cells({ owners: [], ownerCount: 0 });
    expect([none.ownerCount, none.ownerNames, none.guestCount, none.guestNames]).toEqual([0, null, 0, null]);
  });

  it("names the kind and the visibility", () => {
    expect([cells({}).groupKind, cells({ team: false }).groupKind]).toEqual(["Team", "Group"]);
    expect([cells({}).visibility, cells({ visibility: "HiddenMembership" }).visibility, cells({ visibility: null }).visibility]).toEqual(["Private", "Hidden membership", NOT_AVAILABLE]);
  });

  it("gives every demo row a cell for each column but the scan time, fires every rule, and stays the same per seed", () => {
    const all = demoGroups().map((b) => rowsForBundle(b, NOW));
    for (const [v, def] of Object.entries(GROUP_VIEWS)) {
      for (const r of all.flatMap((x) => x.rows[v as keyof typeof GROUP_VIEWS])) {
        for (const c of def.columns.filter((c) => c.key !== "scanned")) expect(r.cells, `${v}.${c.key}`).toHaveProperty(c.key);
      }
    }
    expect(JSON.stringify(demoGroups())).toBe(JSON.stringify(demoGroups()));
    expect(new Set(all.flatMap((x) => x.findings.map((f) => f.kind)))).toEqual(new Set(Object.keys(RULES)));
    expect(all.some((x) => x.rows.groups[0]!.cells.lastActive === NOT_AVAILABLE)).toBe(true);
    for (const b of demoGroups()) expect(groups.bundleSchema.parse(b)).toEqual(b);
  });

  it("uses only invented .example addresses in the demo", () => {
    for (const { group: g } of demoGroups()) expect(g.mail).toMatch(/\.example$/);
  });
});
