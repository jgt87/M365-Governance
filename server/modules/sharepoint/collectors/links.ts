// Sharing links. Each link in SharePoint has a hidden site group named
// `SharingLinks.<item guid>.<type>.<link id>`, so the shared items are found without a walk of
// every file (method from the PnP script sample "spo-audit-sharing-links", MIT; see
// THIRD_PARTY_NOTICES.md). The group name is only a hint: scope and type come from the item's
// permissions in Graph. GET only (D-006).
import { LINK_SCOPES, type SharingLink } from "../../../../shared/modules/sharepoint/model";
import { GRAPH as G, mapPool, type ReadOnlyClient } from "../../../graph/client";
import { spPath, spString } from "./sharepoint";

const GUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const GROUP_RE = new RegExp(`^SharingLinks\\.(${GUID})\\.([A-Za-z]+)\\.(${GUID})$`, "i");

export function parseSharingGroup(title: string): { itemGuid: string; hint: string } | null {
  const m = GROUP_RE.exec(title);
  return m ? { itemGuid: m[1]!.toLowerCase(), hint: m[2]! } : null;
}

interface RawPermission {
  id: string;
  expirationDateTime?: string | null;
  hasPassword?: boolean;
  grantedToIdentitiesV2?: unknown[];
  link?: { scope?: string; type?: string } | null;
}

const SCOPES = new Set<string>(LINK_SCOPES);

/** Graph uses 0001-01-01 for "no expiry". */
export function expiry(value: string | null | undefined): string | null {
  if (!value || value.startsWith("0001-")) return null;
  return value;
}

export function linkFromPermission(p: RawPermission, base: Pick<SharingLink, "siteId" | "itemId" | "itemPath" | "isFolder">): SharingLink | null {
  const scope = p.link?.scope;
  if (!scope || !SCOPES.has(scope)) return null;
  return {
    ...base,
    id: p.id,
    scope: scope as SharingLink["scope"],
    type: p.link?.type ?? "unknown",
    expires: expiry(p.expirationDateTime),
    hasPassword: p.hasPassword === true,
    recipients: p.grantedToIdentitiesV2?.length ?? 0,
  };
}

interface ItemRef {
  path: string;
  isFolder: boolean;
  listId: string;
  itemId: number;
}

/** Finds a file or folder by its unique id, with the list and item ids Graph needs. */
async function resolveItem(c: ReadOnlyClient, siteUrl: string, guid: string): Promise<ItemRef | null> {
  for (const kind of ["GetFileById", "GetFolderById"] as const) {
    const base = spPath(siteUrl, `/_api/web/${kind}(${spString(guid)})`);
    const item = await c.get<{ ServerRelativeUrl?: string }>("sharepoint", `${base}?$select=ServerRelativeUrl`).catch(() => null);
    if (!item?.ServerRelativeUrl) continue;
    const fields = await c.get<{ Id: number }>("sharepoint", `${base}/ListItemAllFields?$select=Id`);
    const list = await c.get<{ Id: string }>("sharepoint", `${base}/ListItemAllFields/ParentList?$select=Id`);
    return { path: item.ServerRelativeUrl, isFolder: kind === "GetFolderById", listId: list.Id, itemId: fields.Id };
  }
  return null;
}

export interface LinkResult {
  links: SharingLink[];
  /** Shared items found, and how many of them were read (the rest are over the limit per site). */
  items: number;
  read: number;
}

export async function collectLinks(c: ReadOnlyClient, site: { id: string; url: string; graphId: string }, maxItems = Infinity): Promise<LinkResult> {
  const groups = await c.getAll<{ Title: string }>("sharepoint", `${spPath(site.url, "/_api/web/sitegroups")}?$select=Title&$filter=startswith(Title,'SharingLinks.')`);
  const all = [...new Set(groups.map((g) => parseSharingGroup(g.Title)?.itemGuid).filter((g): g is string => !!g))];
  const guids = all.slice(0, maxItems);
  const perItem = await mapPool(guids, 4, async (guid) => {
    const ref = await resolveItem(c, site.url, guid);
    if (!ref) return [];
    const perms = await c.getAll<RawPermission>("graph", `${G}/v1.0/sites/${site.graphId}/lists/${ref.listId}/items/${ref.itemId}/driveItem/permissions`);
    const base = { siteId: site.id, itemId: guid, itemPath: ref.path, isFolder: ref.isFolder };
    return perms.map((p) => linkFromPermission(p, base)).filter((l): l is SharingLink => l !== null);
  });
  return { links: perItem.flat(), items: all.length, read: guids.length };
}
