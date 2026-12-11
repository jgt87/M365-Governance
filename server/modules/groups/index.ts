// Groups and Teams collector (D-015): every Microsoft 365 group, whether it has a team, its owners,
// its members and guests, visibility, created date and the last activity from the usage reports.
// One pass in layer 1; layer 2 has nothing left. GET only through the ReadOnlyClient (D-006).
import { z } from "zod";
import type { CollectError } from "../../../shared/model";
import { groupBundle, MAX_NAMES, VISIBILITIES, type Group } from "../../../shared/modules/groups/model";
import { USER_TYPE_WORD } from "../../../shared/modules/licenses/words";
import { GRAPH as G, HttpError, type ReadOnlyClient } from "../../graph/client";
import { eachUntilStopped, type Collector, type ModuleRun } from "../collector";
import { readActivity, type ActivityMap } from "./activity";

// Graph scope URIs are the resource address and the permission name.
const GRAPH_SCOPES = [
  // The group list: name, mail, visibility, created date, whether it has a team.
  `${G}/Group.Read.All`,
  // owners and members of each group.
  `${G}/GroupMember.Read.All`,
  // The Microsoft 365 groups and Teams team activity reports. Without it, last activity shows "Not available".
  `${G}/Reports.Read.All`,
] as const;

const UNIFIED = encodeURIComponent("groupTypes/any(c:c eq 'Unified')");
/** resourceProvisioningOptions holds "Team" for a group with a team; compared in lower case. */
const TEAM_OPTION = "team";
/** userType of a guest member: the Licenses module's word is Graph's own value. */
const GUEST_TYPE = USER_TYPE_WORD.guest;
const FIELDS = "id,displayName,mail,visibility,createdDateTime,resourceProvisioningOptions";
const PHASE = "Reading groups";

const rawGroupSchema = z.object({
  id: z.string(),
  displayName: z.string().nullish(),
  mail: z.string().nullish(),
  visibility: z.string().nullish(),
  createdDateTime: z.string().nullish(),
  resourceProvisioningOptions: z.array(z.string()).nullish(),
});
type RawGroup = z.infer<typeof rawGroupSchema>;

const rawMemberSchema = z.object({ id: z.string(), displayName: z.string().nullish(), userPrincipalName: z.string().nullish(), userType: z.string().nullish() });
type RawMember = z.infer<typeof rawMemberSchema>;

export const groupListUrl = () => `${G}/v1.0/groups?$filter=${UNIFIED}&$select=${FIELDS}&$top=999`;
export const ownersUrl = (id: string) => `${G}/v1.0/groups/${encodeURIComponent(id)}/owners?$select=id,displayName,userPrincipalName&$top=999`;
export const membersUrl = (id: string) => `${G}/v1.0/groups/${encodeURIComponent(id)}/members?$select=id,displayName,userPrincipalName,userType&$top=999`;

/** Every Microsoft 365 group. A refusal here stops the module: nothing would be "no findings". */
export async function readGroups(c: ReadOnlyClient): Promise<RawGroup[]> {
  return (await c.getAll<unknown>("graph", groupListUrl())).map((r) => rawGroupSchema.parse(r));
}

/** Owners or members of one group; null when Graph refuses or fails (unknown, not "none"). */
export async function readPeople(c: ReadOnlyClient, url: string): Promise<RawMember[] | null> {
  try {
    return (await c.getAll<unknown>("graph", url)).map((r) => rawMemberSchema.parse(r));
  } catch (err) {
    if (err instanceof HttpError) return null;
    throw err;
  }
}

const nameOf = (m: RawMember) => m.displayName || m.userPrincipalName || m.id;
const names = (list: RawMember[]) => list.slice(0, MAX_NAMES).map(nameOf);
const visibilityOf = (s: string | null | undefined): Group["visibility"] => VISIBILITIES.find((v) => v.toLowerCase() === (s ?? "").toLowerCase()) ?? null;

function ownerFacts(owners: RawMember[] | null) {
  return { owners: names(owners ?? []), ownerCount: owners?.length ?? 0, ownersKnown: owners !== null };
}

function memberFacts(members: RawMember[] | null) {
  const guests = (members ?? []).filter((m) => m.userType === GUEST_TYPE);
  return { memberCount: members?.length ?? 0, guests: names(guests), guestCount: guests.length, membersKnown: members !== null };
}

function activityFacts(id: string, activity: ActivityMap | null) {
  const key = id.toLowerCase();
  const known = activity?.has(key) ?? false;
  return { lastActivity: known ? activity!.get(key)! : null, activityKnown: known };
}

export function toGroup(g: RawGroup, owners: RawMember[] | null, members: RawMember[] | null, activity: ActivityMap | null): Group {
  return {
    id: g.id, name: g.displayName || g.mail || g.id, mail: g.mail ?? null, visibility: visibilityOf(g.visibility),
    team: (g.resourceProvisioningOptions ?? []).some((o) => o.toLowerCase() === TEAM_OPTION), created: g.createdDateTime ?? null,
    ...ownerFacts(owners), ...memberFacts(members), ...activityFacts(g.id, activity),
  };
}

const error = (step: string, message: string): CollectError => ({ module: "groups", itemId: null, step, message });

/** How many of `groups` miss a fact, as a run note; null when none does. */
function missing(groups: Group[], known: (g: Group) => boolean, what: string, permission: string): string | null {
  const n = groups.filter((g) => !known(g)).length;
  return n ? `${what} not readable for ${n} of ${groups.length} groups: ${permission} The column shows Not available.` : null;
}

/** Run notes: reports not read, and owners, members or activity not known for some groups. */
export function groupNotes(reportNotes: string[], groups: Group[]): CollectError[] {
  const out = reportNotes.map((n) => error("activity report", n));
  const notes = [
    missing(groups, (g) => g.ownersKnown, "Owner lists", "they need the permission GroupMember.Read.All."),
    missing(groups, (g) => g.membersKnown, "Member lists", "they need the permission GroupMember.Read.All."),
    missing(groups, (g) => g.activityKnown, "Activity", "it needs the permission Reports.Read.All, and the usage reports must show group IDs (Microsoft 365 admin center, Reports, concealed names off)."),
  ];
  for (const n of notes) if (n) out.push(error("group details", n));
  return out;
}

async function list(m: ModuleRun): Promise<void> {
  m.onProgress({ phase: PHASE, done: 0, total: 0 });
  const raw = await readGroups(m.client);
  const { activity, notes } = await readActivity(m.client);
  let done = 0;
  const groups = await eachUntilStopped(m.signal, raw, m.limits.parallelSites, async (g) => {
    const out = toGroup(g, await readPeople(m.client, ownersUrl(g.id)), await readPeople(m.client, membersUrl(g.id)), activity);
    m.onProgress({ phase: PHASE, done: ++done, total: raw.length });
    return out;
  });
  // A stopped run stores no part of the list: the earlier run's copy stays.
  if (!groups) return;
  m.run.putItems("groups", groups.map(groupBundle), m.now().toISOString());
  const errors = groupNotes(notes, groups);
  if (errors.length) m.run.addErrors(errors);
}

/** No checks before a run, and nothing to name: the module reads every group in layer 1. */
const prepare: Collector["prepare"] = async () => ({ context: {}, tenantDomain: null });

export const groupsCollector: Collector = { id: "groups", graphScopes: GRAPH_SCOPES, selectionKeys: () => [], prepare, list, scan: async () => {} };
