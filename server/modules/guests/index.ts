// Guests collector (D-015): every guest user, the invite state, when the guest was added, the last
// sign-in (only with AuditLog.Read.All and Entra ID P1, else "Not available") and the groups the
// guest is a direct member of. One pass in layer 1; layer 2 has nothing left.
// GET only through the ReadOnlyClient (D-006). Permissions checked on Microsoft Learn 2026-12-11.
import { z } from "zod";
import type { CollectError } from "../../../shared/model";
import { guestBundle, INVITE_STATES, MAX_GROUPS, type Guest, type GuestGroup } from "../../../shared/modules/guests/model";
import { GRAPH as G, HttpError, type ReadOnlyClient } from "../../graph/client";
import { eachUntilStopped, type Collector, type ModuleRun } from "../collector";

const GRAPH_SCOPES = [
  // The guest list: userType, invite state, created date.
  "https://graph.microsoft.com/User.Read.All",
  // memberOf: the groups each guest is in.
  "https://graph.microsoft.com/GroupMember.Read.All",
  // signInActivity; it also needs Entra ID P1. Without either, sign-in shows "Not available".
  "https://graph.microsoft.com/AuditLog.Read.All",
] as const;

const FIELDS = "id,displayName,mail,userPrincipalName,accountEnabled,createdDateTime,externalUserState,externalUserStateChangeDateTime";
const GUEST_FILTER = encodeURIComponent("userType eq 'Guest'");

/** Page sizes for the guest list with sign-in: signInActivity pages hold at most 500. */
const SIGN_IN_PAGES = [500, 100];

const PHASE = "Reading guests";

const rawGuestSchema = z.object({
  id: z.string(),
  displayName: z.string().nullish(),
  mail: z.string().nullish(),
  userPrincipalName: z.string(),
  accountEnabled: z.boolean().nullish(),
  createdDateTime: z.string().nullish(),
  externalUserState: z.string().nullish(),
  externalUserStateChangeDateTime: z.string().nullish(),
  signInActivity: z.object({ lastSuccessfulSignInDateTime: z.string().nullish() }).nullish(),
});
type RawGuest = z.infer<typeof rawGuestSchema>;

const memberSchema = z.object({ "@odata.type": z.string().nullish(), id: z.string(), displayName: z.string().nullish() });

export const guestListUrl = (top: number, signIn: boolean) => `${G}/v1.0/users?$filter=${GUEST_FILTER}&$select=${FIELDS}${signIn ? ",signInActivity" : ""}&$top=${top}`;
export const memberOfUrl = (id: string) => `${G}/v1.0/users/${encodeURIComponent(id)}/memberOf?$select=id,displayName&$top=999`;

/**
 * Every guest, with sign-in when the tenant gives it. A 403 (no AuditLog.Read.All or no Entra ID
 * P1) reads them without sign-in at once; a 5xx that survives the client's retries starts the list
 * again with smaller pages, then without sign-in, and `note` says why (as the Licenses module does).
 */
export async function readGuests(c: ReadOnlyClient): Promise<{ guests: RawGuest[]; signInKnown: boolean; note: string | null }> {
  let note: string | null = null;
  for (const top of SIGN_IN_PAGES) {
    try {
      const raw = await c.getAll<unknown>("graph", guestListUrl(top, true));
      return { guests: raw.map((r) => rawGuestSchema.parse(r)), signInKnown: true, note: null };
    } catch (err) {
      if (!(err instanceof HttpError) || !(err.status === 403 || err.status >= 500)) throw err;
      if (err.status === 403) break;
      note = `Last sign-in not read: Microsoft Graph answered ${err.message} while listing the guests.`;
    }
  }
  const raw = await c.getAll<unknown>("graph", guestListUrl(999, false));
  return { guests: raw.map((r) => rawGuestSchema.parse(r)), signInKnown: false, note };
}

/** The groups a guest is a direct member of; null when Graph refuses or fails (unknown, not "none"). */
export async function readGroups(c: ReadOnlyClient, guestId: string): Promise<GuestGroup[] | null> {
  try {
    const raw = await c.getAll<unknown>("graph", memberOfUrl(guestId));
    return raw
      .map((r) => memberSchema.parse(r))
      .filter((m) => m["@odata.type"] === "#microsoft.graph.group")
      .slice(0, MAX_GROUPS)
      .map((m) => ({ id: m.id, name: m.displayName || m.id }));
  } catch (err) {
    if (err instanceof HttpError) return null;
    throw err;
  }
}

const inviteOf = (s: string | null | undefined): Guest["invite"] => (INVITE_STATES as readonly string[]).includes(s ?? "") ? (s as Guest["invite"]) : null;

export function toGuest(u: RawGuest, signInKnown: boolean, groups: GuestGroup[] | null): Guest {
  return {
    id: u.id, name: u.displayName || u.mail || u.userPrincipalName, mail: u.mail ?? null, upn: u.userPrincipalName, enabled: u.accountEnabled !== false,
    created: u.createdDateTime ?? null, invite: inviteOf(u.externalUserState), inviteChanged: u.externalUserStateChangeDateTime ?? null,
    lastSignIn: u.signInActivity?.lastSuccessfulSignInDateTime ?? null, signInKnown, groups: groups ?? [], groupsKnown: groups !== null,
  };
}

const error = (step: string, message: string): CollectError => ({ module: "guests", itemId: null, step, message });

/** Run notes: sign-in not read, memberships not read for some guests. */
export function guestNotes(signInKnown: boolean, listNote: string | null, guests: Guest[]): CollectError[] {
  const out: CollectError[] = [];
  if (listNote) out.push(error("guest list", listNote));
  else if (!signInKnown) out.push(error("guest list", "Last sign-in not readable: it needs the permission AuditLog.Read.All and Entra ID P1. The column shows Not available."));
  const unknown = guests.filter((g) => !g.groupsKnown).length;
  if (unknown) out.push(error("group memberships", `Group memberships not readable for ${unknown} of ${guests.length} guests: they need the permission GroupMember.Read.All. The column shows Not available.`));
  return out;
}

async function list(m: ModuleRun): Promise<void> {
  m.onProgress({ phase: PHASE, done: 0, total: 0 });
  const { guests: raw, signInKnown, note } = await readGuests(m.client);
  let done = 0;
  const guests = await eachUntilStopped(m.signal, raw, m.limits.parallelSites, async (u) => {
    const g = toGuest(u, signInKnown, await readGroups(m.client, u.id));
    m.onProgress({ phase: PHASE, done: ++done, total: raw.length });
    return g;
  });
  // A stopped run stores no part of the list: the earlier run's copy stays.
  if (!guests) return;
  m.run.putItems("guests", guests.map(guestBundle), m.now().toISOString());
  const errors = guestNotes(signInKnown, note, guests);
  if (errors.length) m.run.addErrors(errors);
}

export const guestsCollector: Collector = {
  id: "guests",
  graphScopes: GRAPH_SCOPES,
  selectionKeys: () => [],
  prepare: async () => ({ context: {}, tenantDomain: null }),
  list,
  scan: async () => {},
};
