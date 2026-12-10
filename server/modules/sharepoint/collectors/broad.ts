// Broad access at site level: role assignments that give "Everyone", "Everyone except external
// users" or a large group access, directly or through a SharePoint group. The claim names come
// from the PnP script sample "spo-get-everyone-everyoneexceptexternalusers" (MIT; see
// THIRD_PARTY_NOTICES.md). GET only (D-006). v1 reads the site's root web only.
import type { BroadGrant } from "../../../../shared/modules/sharepoint/model";
import { GRAPH as G, mapPool, type ReadOnlyClient } from "../../../graph/client";
import { spPath } from "./sharepoint";


export type Claim =
  | { kind: "everyoneExceptExternal" }
  | { kind: "everyone" }
  | { kind: "entraGroup"; groupId: string }
  | { kind: "other" };

const GUID = "([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})";
const ENTRA_GROUP = new RegExp(`^c:0[to]\\.c\\|(?:tenant|federateddirectoryclaimprovider)\\|${GUID}$`, "i");

export function classifyLogin(login: string): Claim {
  const l = login.toLowerCase();
  if (l.startsWith("c:0-.f|rolemanager|spo-grid-all-users/")) return { kind: "everyoneExceptExternal" };
  if (l === "c:0(.s|true" || l === "c:0!.s|windows") return { kind: "everyone" };
  const m = ENTRA_GROUP.exec(l);
  if (m) return { kind: "entraGroup", groupId: m[1]! };
  return { kind: "other" };
}

interface Member {
  Id: number;
  Title: string;
  LoginName: string;
  PrincipalType: number;
}

interface Assignment {
  Member: Member;
  RoleDefinitionBindings: { Name: string }[];
}

const SP_GROUP = 8;

/** Roles that give real access; "Limited Access" alone only lets a user pass through to an item. */
export function realRoles(bindings: { Name: string }[]): string[] {
  return bindings.map((b) => b.Name).filter((n) => n !== "Limited Access" && n !== "Web-Only Limited Access");
}

async function membersOf(c: ReadOnlyClient, siteUrl: string, m: Member): Promise<Member[]> {
  if (m.PrincipalType !== SP_GROUP) return [m];
  if (m.Title.startsWith("SharingLinks.")) return [];
  return c.getAll<Member>("sharepoint", `${spPath(siteUrl, `/_api/web/sitegroups/GetById(${m.Id})/users`)}?$select=Id,Title,LoginName,PrincipalType`);
}

/** Direct member count; null when unknown. $count returns a bare number as text/plain. */
async function memberCount(c: ReadOnlyClient, groupId: string): Promise<number | null> {
  const headers = { ConsistencyLevel: "eventual", Accept: "text/plain" };
  const r = await c.get<unknown>("graph", `${G}/v1.0/groups/${groupId}/members/$count`, headers).catch(() => null);
  return typeof r === "number" ? r : null;
}

export async function collectBroad(c: ReadOnlyClient, site: { id: string; url: string }): Promise<BroadGrant[]> {
  const url = `${spPath(site.url, "/_api/web/roleassignments")}?$expand=Member,RoleDefinitionBindings&$select=Member/Id,Member/Title,Member/LoginName,Member/PrincipalType,RoleDefinitionBindings/Name`;
  const assignments = await c.getAll<Assignment>("sharepoint", url);
  const grants = await mapPool(assignments, 4, async (a) => {
    const roles = realRoles(a.RoleDefinitionBindings);
    if (roles.length === 0) return [];
    const members = await membersOf(c, site.url, a.Member);
    return grantsFor(c, site.id, members, roles.join(", "), a.Member.PrincipalType === SP_GROUP ? a.Member.Title : null);
  });
  return grants.flat();
}

async function grantsFor(c: ReadOnlyClient, siteId: string, members: Member[], role: string, via: string | null): Promise<BroadGrant[]> {
  const out: BroadGrant[] = [];
  for (const m of members) {
    const claim = classifyLogin(m.LoginName);
    if (claim.kind === "other") continue;
    const name = via ? `${m.Title} (in ${via})` : m.Title;
    if (claim.kind === "entraGroup") {
      out.push({ siteId, principal: "largeGroup", principalName: name, memberCount: await memberCount(c, claim.groupId), role, path: "/" });
    } else {
      out.push({ siteId, principal: claim.kind, principalName: name, memberCount: null, role, path: "/" });
    }
  }
  return out;
}
