// Helpers for SharePoint REST URLs. Values go into URLs through these functions only, so
// quoting is done once, at the sink (security rules: injection).

/** A site URL joined with an API path; the site URL must be https on a SharePoint host. */
export function spPath(siteUrl: string, apiPath: string): string {
  const u = new URL(siteUrl);
  if (u.protocol !== "https:" || !/\.sharepoint\.com$/i.test(u.hostname)) throw new Error("Not a SharePoint site URL.");
  return `${u.origin}${u.pathname.replace(/\/+$/, "")}${apiPath}`;
}

/** A SharePoint REST string literal: single quotes doubled, then URL-encoded. */
export function spString(value: string): string {
  return encodeURIComponent(`'${value.replace(/'/g, "''")}'`);
}
