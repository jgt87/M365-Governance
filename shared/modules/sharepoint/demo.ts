// A fictional tenant for demo mode and tests. Every name is invented; addresses use the
// reserved `.example` domain. Deterministic: the same seed gives the same tenant.
import { DEMO_DOMAIN, DEMO_START, rng } from "../../demoData";
import type { CollectError, Person } from "../../model";
import { LOCK_STATES, SHARING_LEVELS, UNMANAGED_POLICIES } from "../tenant/psNames";
import { PS_SEED } from "../tenant/demo";
import { EDIT_LINK, type BroadGrant, type LibraryLabels, type OtherFile, type SharingLink, type Site, type SitePs, type SiteRecords } from "./model";

export { DEMO_DOMAIN };
const HOST = "https://demo-tenant.sharepoint.example";

const PEOPLE = ["Ada Verhoef", "Bram Oosting", "Chloe Marsh", "Dev Patel", "Eline Kort", "Farid Nassar", "Greta Lind", "Hugo Brandt"];
const SITE_NAMES = [
  "Finance", "HR policies", "Project Atlas", "Sales EMEA", "Board", "IT service desk", "Marketing assets",
  "Legal contracts", "Product roadmap", "Facilities", "Payroll", "Customer success", "Engineering wiki",
  "Recruitment", "Brand guidelines", "Procurement", "Quality", "Training", "Partner portal", "Archive 2021",
];
/** The demo's labels with a sensitivity value as Graph gives it (higher: more sensitive). */
const LABELS = [
  { id: "lbl-public", name: "Public", sensitivity: 0 },
  { id: "lbl-internal", name: "Internal", sensitivity: 1 },
  { id: "lbl-confidential", name: "Confidential", sensitivity: 2 },
  { id: "lbl-highly", name: "Highly confidential", sensitivity: 3 },
];
const [, INTERNAL, CONFIDENTIAL] = LABELS as [unknown, (typeof LABELS)[number], (typeof LABELS)[number]];

/** The most sensitive label with files, as the label collector works it out (no random draw). */
const topOf = (internal: number, confidential: number): LibraryLabels["top"] => {
  const top = confidential > 0 ? CONFIDENTIAL : internal > 0 ? INTERNAL : null;
  return top ? { name: top.name, sensitivity: top.sensitivity } : null;
};
const LINK_TYPES = ["view", EDIT_LINK];

function person(name: string): Person {
  return { name, email: `${name.toLowerCase().replace(/\s+/g, ".")}@${DEMO_DOMAIN}` };
}

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

// The helpers below draw from the generator in a fixed order; changing that order changes
// every demo value (the golden hashes in rules.test.ts catch it).
interface Rand {
  r: () => number;
  pick: <T>(xs: readonly T[]) => T;
}

const DAY = 86_400_000;
const pad = (i: number) => String(i + 1).padStart(2, "0");
function readabilityFor(i: number): Site["readability"] {
  // Past the first 20 sites (large demos only), every fourth site waits for the detailed scan.
  if (i >= SITE_NAMES.length && i % 4 === 3) return "pending";
  if (i % 7 === 6) return "none";
  return i % 5 === 4 ? "partial" : "full";
}

/** Site name i: the base names, then numbered copies for large demos. */
const siteName = (i: number) => (i < SITE_NAMES.length ? SITE_NAMES[i]! : `${SITE_NAMES[i % SITE_NAMES.length]} ${Math.floor(i / SITE_NAMES.length) + 1}`);

function demoSite(R: Rand, name: string, i: number, now: number): Site {
  const { r, pick } = R;
  const readability = readabilityFor(i);
  const ownerCount = Math.floor(r() * 3);
  const daysIdle = Math.floor(r() * 400);
  const anon = r() < 0.3 ? 1 + Math.floor(r() * 4) : 0;
  const org = Math.floor(r() * 6);
  const isGroup = r() < 0.6;
  return {
    id: `site-${pad(i)}`,
    url: `${HOST}/sites/${slug(name)}`,
    title: name,
    template: isGroup ? "GROUP#0" : "SITEPAGEPUBLISHING#0",
    owners: Array.from({ length: ownerCount }, () => person(pick(PEOPLE))),
    lastActivity: new Date(now - daysIdle * DAY).toISOString().slice(0, 10),
    storageBytes: Math.floor(r() * 50e9),
    fileCount: Math.floor(r() * 20_000),
    label: r() < 0.5 ? pick(LABELS) : null,
    groupId: isGroup ? `grp-${pad(i)}` : null,
    isTeam: isGroup && r() < 0.7,
    readability,
    readError: readability === "none" ? "The signed-in account has no access to this site." : null,
    reportLinks: { anonymous: anon, organization: org, guest: Math.floor(r() * 3), member: Math.floor(r() * 8) },
    externalSharing: pick(["Disabled", "ExistingExternalUserSharingOnly", "ExternalUserSharingOnly", "ExternalUserAndGuestSharing"]),
  };
}

function demoLinks(R: Rand, site: Site, now: number): SharingLink[] {
  const { r, pick } = R;
  const anon = site.reportLinks?.anonymous ?? 0;
  const total = anon + (site.reportLinks?.organization ?? 0);
  return Array.from({ length: total }, (_, k) => ({
    id: `${site.id}-link-${k}`,
    siteId: site.id,
    itemId: `${site.id}-item-${k}`,
    itemPath: `/Shared Documents/${pick(["Reports", "Plans", "Contracts", "Exports"])}/file-${k + 1}.${pick(["docx", "xlsx", "pdf", "pptx"])}`,
    isFolder: r() < 0.15,
    scope: k < anon ? "anonymous" : "organization",
    type: pick(LINK_TYPES),
    expires: r() < 0.4 ? new Date(now + 30 * DAY).toISOString() : null,
    hasPassword: false,
    recipients: 0,
  }));
}

/** Demo file types that cannot take a label: share of the other files and a file name. */
const OTHER_TYPES = [
  { type: "txt", share: 0.4, name: "notes" },
  { type: "png", share: 0.25, name: "screenshot" },
  { type: "zip", share: 0.15, name: "export" },
  { type: "csv", share: 0.2, name: "data" },
] as const;
/** Demo files listed per type: few, so a type shows "the newest … listed". */
const DEMO_LISTED = 6;
const HOUR_MS = 3_600_000;

/** Counts per type and the newest files, from the count alone: no random draw (the draw order stays). */
function demoOthers(site: Site, otherFiles: number, now: number): Pick<LibraryLabels, "otherTypes" | "otherList"> {
  const otherTypes: Record<string, number> = {};
  const otherList: OtherFile[] = [];
  let left = otherFiles;
  OTHER_TYPES.forEach((t, k) => {
    const count = k === OTHER_TYPES.length - 1 ? left : Math.floor(otherFiles * t.share);
    left -= count;
    if (count === 0) return;
    otherTypes[t.type] = count;
    for (let i = 0; i < Math.min(count, DEMO_LISTED); i++) {
      const name = `${t.name}-${i + 1}.${t.type}`;
      otherList.push({ name, type: t.type, url: `${site.url}/Shared Documents/Archive/${name}`, modified: new Date(now - (i * OTHER_TYPES.length + k + 1) * 26 * HOUR_MS).toISOString() });
    }
  });
  otherList.sort((a, b) => (b.modified ?? "").localeCompare(a.modified ?? ""));
  return { otherTypes, otherList };
}

function demoLabels(R: Rand, site: Site, now: number): LibraryLabels {
  const files = Math.floor(R.r() * 5000);
  const labelled = Math.floor(files * R.r());
  const internal = Math.floor(labelled * 0.6);
  const byLabel = { [INTERNAL.name]: internal, [CONFIDENTIAL.name]: labelled - internal };
  // Documents of other types: a share of the files, with no random draw (the draw order stays).
  const otherFiles = Math.floor(files / 6);
  return {
    siteId: site.id, driveId: `${site.id}-drive`, library: "Documents", files, labelled, byLabel, complete: site.readability === "full",
    top: topOf(internal, labelled - internal), otherFiles, ...demoOthers(site, otherFiles, now),
  };
}

function demoBroad(R: Rand, siteId: string): BroadGrant[] {
  const out: BroadGrant[] = [];
  const grant = (g: Omit<BroadGrant, "siteId">) => out.push({ siteId, ...g });
  if (R.r() < 0.25) grant({ principal: "everyoneExceptExternal", principalName: "Everyone except external users", memberCount: null, role: "Read", path: "/" });
  if (R.r() < 0.1) grant({ principal: "everyone", principalName: "Everyone", memberCount: null, role: "Read", path: "/Shared Documents" });
  if (R.r() < 0.2) grant({ principal: "largeGroup", principalName: "All staff (demo)", memberCount: 300 + Math.floor(R.r() * 2000), role: "Edit", path: "/" });
  return out;
}

/** The demo tenant's SharePoint sharing level (new and existing guests), in Graph's form. */
const DEMO_TENANT_SHARING = SHARING_LEVELS[2];
const SITE_SHARING = SHARING_LEVELS;

/** Every site's PowerShell facts as if a session were connected (D-026), from their own generator. */
function demoSitesPs(sites: Site[], seed: number, now: number): Record<string, SitePs> {
  const r = rng(seed + PS_SEED);
  const readAt = new Date(now).toISOString();
  return Object.fromEntries(sites.map((s): [string, SitePs] => [s.id, {
    state: "read", readAt, note: null, sharing: SITE_SHARING[Math.floor(r() * SITE_SHARING.length)]!, tenantSharing: DEMO_TENANT_SHARING,
    unmanagedDevices: UNMANAGED_POLICIES[r() < 0.8 ? 0 : 1], lockState: LOCK_STATES[r() < 0.1 ? 2 : 0], restricted: r() < 0.3,
  }]));
}

/** The demo tenant: who it is, when it was read, and its SharePoint records. */
export interface DemoTenant extends SiteRecords {
  id: string;
  tenant: { id: string; domain: string };
  startedAt: string;
  finishedAt: string;
  errors: CollectError[];
}

export function demoTenant(seed = 7, now = DEMO_START, count = SITE_NAMES.length): DemoTenant {
  const r = rng(seed);
  const R: Rand = { r, pick: (xs) => xs[Math.floor(r() * xs.length)]! };
  const sites: Site[] = [];
  const links: SharingLink[] = [];
  const labels: LibraryLabels[] = [];
  const broad: BroadGrant[] = [];
  for (let i = 0; i < count; i++) {
    const site = demoSite(R, siteName(i), i, now);
    sites.push(site);
    if (site.readability === "none" || site.readability === "pending") continue;
    links.push(...demoLinks(R, site, now));
    labels.push(demoLabels(R, site, now));
    broad.push(...demoBroad(R, site.id));
  }
  return {
    id: "2026-12-01T090000Z",
    tenant: { id: "00000000-0000-4000-8000-000000000000", domain: DEMO_DOMAIN },
    startedAt: new Date(now).toISOString(),
    finishedAt: new Date(now + 4 * 60_000).toISOString(),
    sites,
    links,
    labels,
    broad,
    ps: demoSitesPs(sites, seed, now),
    errors: [{ module: "sharepoint", itemId: "site-07", step: "links", message: "Access denied (403)." }],
  };
}
