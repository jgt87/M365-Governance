import { describe, expect, it } from "vitest";
import { fakeFetch } from "../../../tests/helpers/fakeFetch";
import { ReadOnlyClient } from "../../graph/client";
import { groupListUrl, groupNotes, membersUrl, ownersUrl, readGroups, readPeople, toGroup } from ".";
import { addReport, GROUP_REPORT, readActivity, TEAM_REPORT, type ActivityMap } from "./activity";

const client = (f: ReturnType<typeof fakeFetch>) => new ReadOnlyClient({ fetch: f.fetch, token: async () => "t", maxTries: 1, sleep: async () => {} });
const raw = {
  id: "G1", displayName: "Project Delta", mail: "project.delta@demo-tenant.example", visibility: "Public",
  createdDateTime: "2025-01-10T08:00:00Z", resourceProvisioningOptions: ["Team"],
};
const ok = (value: unknown[]) => [{ status: 200, body: { value } }];
const refused = [{ status: 403, body: { error: { message: "no" } } }];

describe("groups collector", () => {
  it("lists Microsoft 365 groups only, by a GET with the Unified filter", async () => {
    const f = fakeFetch({ [groupListUrl()]: ok([raw]) });
    expect((await readGroups(client(f))).map((g) => g.id)).toEqual(["G1"]);
    expect(f.calls.every((c) => c.method === "GET")).toBe(true);
    expect(decodeURIComponent(f.calls[0]!.url)).toContain("$filter=groupTypes/any(c:c eq 'Unified')");
  });

  it("stops the module when the group list is refused, so no group reads as no findings", async () => {
    const f = fakeFetch({ [groupListUrl()]: refused });
    await expect(readGroups(client(f))).rejects.toThrow();
  });

  it("reads owners and members, and gives null when Graph refuses them", async () => {
    const f = fakeFetch({ [ownersUrl("G1")]: ok([{ id: "u1", displayName: "Noor Visser" }]), [membersUrl("G1")]: refused });
    expect(await readPeople(client(f), ownersUrl("G1"))).toEqual([{ id: "u1", displayName: "Noor Visser" }]);
    expect(await readPeople(client(f), membersUrl("G1"))).toBeNull();
    expect(f.calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("merges both activity reports with the newest date per group, by id in any case", () => {
    const m: ActivityMap = new Map();
    addReport(m, [{ groupId: "G1", lastActivityDate: "2026-05-01" }, { groupId: "g2", lastActivityDate: "" }, { lastActivityDate: "2026-01-01" }], { id: "groupId", date: "lastActivityDate" });
    addReport(m, [{ teamId: "g1", lastActivityDate: "2026-06-01" }, { teamId: "G2", lastActivityDate: null }], { id: "teamId", date: "lastActivityDate" });
    expect([...m]).toEqual([["g1", "2026-06-01"], ["g2", null]]);
  });

  it("keeps one report when the other is refused, and gives null when both are", async () => {
    const one = fakeFetch({ [GROUP_REPORT]: ok([{ groupId: "G1", lastActivityDate: "2026-05-01" }]), [TEAM_REPORT]: refused });
    const r = await readActivity(client(one));
    expect([[...r.activity!], r.notes.length]).toEqual([[["g1", "2026-05-01"]], 1]);
    expect(r.notes[0]).toMatch(/Teams team activity report was not read: 403/);
    const none = await readActivity(client(fakeFetch({ [GROUP_REPORT]: refused, [TEAM_REPORT]: refused })));
    expect([none.activity, none.notes.length]).toEqual([null, 2]);
  });

  it("maps a Graph group with guests, owners, team and activity", () => {
    const members = [{ id: "u1", displayName: "Noor Visser", userType: "Member" }, { id: "x1", displayName: "Anouk Bakker", userType: "Guest" }];
    const g = toGroup(raw, [members[0]!], members, new Map([["g1", "2026-05-01"]]));
    expect(g).toMatchObject({
      id: "G1", visibility: "Public", team: true, owners: ["Noor Visser"], ownerCount: 1, ownersKnown: true,
      memberCount: 2, guests: ["Anouk Bakker"], guestCount: 1, membersKnown: true, lastActivity: "2026-05-01", activityKnown: true,
    });
  });

  it("keeps unknown facts unknown: owners, members, activity and visibility", () => {
    const g = toGroup({ ...raw, visibility: "SomethingNew", resourceProvisioningOptions: null }, null, null, null);
    expect(g).toMatchObject({ visibility: null, team: false, ownerCount: 0, ownersKnown: false, membersKnown: false, lastActivity: null, activityKnown: false });
    expect(toGroup(raw, [], [], new Map()).activityKnown).toBe(false);
    const notes = groupNotes(["report refused"], [g]).map((e) => e.message);
    expect(notes).toHaveLength(4);
    expect(notes[1]).toMatch(/Owner lists not readable for 1 of 1 groups/);
    expect(groupNotes([], [toGroup(raw, [], [], new Map([["g1", null]]))])).toEqual([]);
  });
});
