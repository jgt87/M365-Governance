// The facts shown for one site in the drawer, as label and text pairs. Pure.
import type { Site } from "../../../shared/modules/sharepoint/model";
import { formatBytes, formatDate, formatNumber } from "../../lib/format";
import { NO_VALUE, READABILITY_WORD } from "../../lib/wording";

function teamsText(site: Site): string {
  if (site.isTeam) return "Connected to a team";
  return site.groupId ? "Group site, no team" : "No group";
}

function ownersText(site: Site): string {
  return site.owners.map((o) => (o.email ? `${o.name} (${o.email})` : o.name)).join(", ") || NO_VALUE;
}

export function siteFacts(site: Site): [string, string][] {
  return [
    ["Owners", ownersText(site)],
    ["Site label", site.label?.name ?? NO_VALUE],
    ["Teams", teamsText(site)],
    ["External sharing", site.externalSharing ?? NO_VALUE],
    ["Last activity", formatDate(site.lastActivity)],
    ["Storage", `${formatBytes(site.storageBytes)} · ${formatNumber(site.fileCount)} files`],
    ["Read by this tool", `${READABILITY_WORD[site.readability]}${site.readError ? `. ${site.readError}` : ""}`],
  ];
}

/** Only https links are rendered as links (security rules: URLs in href). */
export function safeHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}
