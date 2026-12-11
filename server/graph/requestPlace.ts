// Where a failed request went, as one place per kind of request: host and path with the IDs taken
// out, so 1,000 sites that answer 403 to the same request make one line, not 1,000. Never the query
// (page tokens) and never a download address's path (a credential). Pure.

/** A path part that names one object: a GUID, a Graph site ID ("host,guid,guid"), an account, a long key. */
const ID_PART = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|.*[,@%].*|b!.*|(?=.*\d)[\w-]{20,})$/i;
/** Site and team names in a SharePoint address follow these parts. */
const SITE_PARENT = new Set(["sites", "teams", "personal"]);

export const DOWNLOAD_PLACE = "(report download address)";

/** The place of a request: "graph.microsoft.com/v1.0/sites/{id}/drives". */
export function requestPlace(url: string, download: boolean): string {
  const u = new URL(url);
  if (download) return `${u.host} ${DOWNLOAD_PLACE}`;
  const parts = u.pathname.split("/");
  const out = parts.map((p, i) => (ID_PART.test(p) || (i > 0 && SITE_PARENT.has(parts[i - 1]!.toLowerCase()) && i === 2) ? "{id}" : p));
  return `${u.host}${out.join("/")}`;
}
