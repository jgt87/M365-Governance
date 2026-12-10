// Site addresses from pasted text or a CSV file: every https address on a SharePoint host, in
// any column, once each. Pure; the server checks every address again (collectRequestSchema).
import { MAX_SELECTED_SITES, siteUrlSchema } from "../../../shared/modules/sharepoint/model";

export interface SiteList {
  /** Valid site addresses, first-seen order, without duplicates. */
  sites: string[];
  /** Addresses that are not SharePoint sites (shown so the person can fix them). */
  rejected: string[];
  /** Valid addresses past the limit, left out. */
  overLimit: number;
}

const URL_RE = /https?:\/\/[^\s",;<>'`]+/gi;

/** The site part of an address: scheme, host and /sites/<name> or /teams/<name>, else the root. */
export function siteRoot(address: string): string {
  const u = new URL(address);
  const m = /^\/(sites|teams|personal)\/[^/]+/i.exec(u.pathname);
  return `${u.protocol}//${u.host}${m ? m[0] : ""}`;
}

export function parseSiteList(text: string): SiteList {
  const seen = new Set<string>();
  const sites: string[] = [];
  const rejected: string[] = [];
  let overLimit = 0;
  for (const raw of text.match(URL_RE) ?? []) {
    const ok = siteUrlSchema.safeParse(raw).success;
    if (!ok) {
      rejected.push(raw);
      continue;
    }
    const root = siteRoot(raw);
    const key = root.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (sites.length >= MAX_SELECTED_SITES) overLimit++;
    else sites.push(root);
  }
  return { sites, rejected, overLimit };
}
