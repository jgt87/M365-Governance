// SharePoint item sections: per file type, the documents of a site that cannot take a
// sensitivity label, each type a group that opens to its newest files (D-022).
import { formatDate } from "../../format";
import { safeHref, type ItemSection, type SectionGroup } from "../../itemSections";
import type { LibraryLabels, OtherFile, SiteBundle } from "./model";

/** The folder of a file address: everything before its last "/". */
export const folderOf = (url: string): string => url.slice(0, Math.max(0, url.lastIndexOf("/")));

/** The folder as a path inside the site ("/Shared Documents/Exports"), else the whole address. */
function folderText(folder: string, siteUrl: string): string {
  const inSite = folder.toLowerCase().startsWith(siteUrl.toLowerCase()) ? folder.slice(siteUrl.replace(/\/$/, "").length) : folder;
  try {
    return decodeURIComponent(inSite) || "/";
  } catch {
    return inSite || "/";
  }
}

function fileRow(f: OtherFile, siteUrl: string) {
  const folder = folderOf(f.url);
  return [
    { text: f.name, href: null },
    { text: folderText(folder, siteUrl), href: safeHref(folder) },
    { text: formatDate(f.modified), href: null },
  ];
}

function groups(l: LibraryLabels, siteUrl: string): SectionGroup[] {
  const list = l.otherList ?? [];
  return Object.entries(l.otherTypes ?? {})
    .filter(([, n]) => n > 0)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([type, count]) => ({ label: `.${type}`, count, rows: list.filter((f) => f.type === type).map((f) => fileRow(f, siteUrl)) }));
}

/** The section for one site, or none when the run did not count the other file types. */
export function siteSections(b: SiteBundle): ItemSection[] {
  const l = b.labels.find((x) => x.otherTypes);
  if (!l) return [];
  const listNote = l.otherList === null ? " The list of files could not be read; the counts are complete." : "";
  return [{
    title: "Files that cannot take a label",
    intro: `Documents of a type that SharePoint cannot give a sensitivity label, per file type. Open a type to see its newest files.${listNote}`,
    noun: "file",
    columns: ["File", "Folder", "Last changed"],
    groups: groups(l, b.site.url),
  }];
}
