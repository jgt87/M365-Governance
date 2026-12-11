// SharePoint fixes (D-016): what to change for each finding kind (total over FindingKind), and a
// command only where one is safe without a choice the operator must make. Anyone links get the
// command that removes the link (the file stays); every other kind is a change in words, because it
// needs a choice (which label, which owner, which group) the run cannot know.
import type { Finding } from "../../findings";
import { REVIEW_CHANGE, type Fix, type ModuleFixes, type PsCommand } from "../../fixes";
import type { SharingLink, SiteBundle } from "./model";
import { linkFinding, type FindingKind } from "./rules";

const words = (change: string): Fix => ({ change, command: null });

/** The link a link finding is about, found by the finding's id; null: counted by the usage report. */
function linkOf(f: Finding, b: SiteBundle): SharingLink | null {
  return b.links.find((l) => linkFinding(l)?.id === f.id) ?? null;
}

/** Removes one sharing link of a file or folder; the file or folder itself stays. */
export function removeLinkCommand(l: SharingLink): PsCommand {
  return l.isFolder
    ? { name: "Remove-PnPFolderSharingLink", args: { Folder: l.itemPath, Identity: l.id } }
    : { name: "Remove-PnPFileSharingLink", args: { FileUrl: l.itemPath, Identity: l.id } };
}

function anyoneFix(f: Finding, b: SiteBundle): Fix {
  const l = linkOf(f, b);
  if (!l) return words("Find the Anyone links of this site in its sharing report and remove the ones no one needs; the usage report counted them, the scan did not read them.");
  return { change: "Remove the Anyone link. People who need the file get a link for specific people.", command: removeLinkCommand(l) };
}

export const SP_FIX: Record<FindingKind, (f: Finding, b: SiteBundle) => Fix> = {
  anyoneLink: anyoneFix,
  anyoneEditLink: anyoneFix,
  orgLinkNoExpiry: () => words("Set an expiry date on the link, or remove it when no one needs it."),
  everyone: () => words("Remove Everyone from the permissions here; give access to the groups that need it."),
  everyoneExceptExternal: () => words("Remove Everyone except external users from the permissions here; give access to the groups that need it."),
  largeGroup: () => words("Replace the large group in the permissions here with a smaller group of the people who need access."),
  noSiteLabel: () => words("Apply the sensitivity label that fits the site's content."),
  unlabelledFiles: () => words("Set a default sensitivity label on the library, or label its files."),
  siteLabelBelowFiles: () => words("Raise the site's label to the label of its most sensitive files, or correct the file labels."),
  siteLabelAboveFiles: () => words("Check the site's label against its files' labels; correct the one that is wrong."),
  noOwner: () => words("Add two owners who are responsible for the site's access."),
  singleOwner: () => words("Add a second owner to the site."),
  inactive: () => words("Ask the owners whether the site is still needed; if not, archive it and remove its sharing links."),
  notReadable: () => words("Give the account that runs the scan read access to the site, then scan it again."),
  notScanned: () => words("Scan the site again; its findings may be out of date."),
  siteAllowsAnyone: () => words("SharePoint admin center, Active sites, the site, Settings, External file sharing: set it to New and existing guests or stricter."),
  siteLocked: () => words("Ask the owners whether the lock is meant; if not, unlock the site in the SharePoint admin center."),
  anyoneWithoutRestriction: () => words("Remove the Anyone links no one needs, or turn on restricted access control for the site with the groups that need it."),
};

export const SP_FIXES: ModuleFixes<SiteBundle> = {
  address: (b) => b.site.url || null,
  fix: (f, b) => SP_FIX[f.kind as FindingKind]?.(f, b) ?? words(REVIEW_CHANGE),
};
