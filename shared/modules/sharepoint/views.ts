// SharePoint module views. Keys are local; the registry addresses them as `sharepoint/<key>`.
import { col, RISK_COLUMN, SCANNED_KEY, type ViewDef } from "../../viewDefs";
import { COPILOT_KEY, EXPOSURE_KEY } from "./exposure";
import { LIMITS } from "./rules";
import { INACTIVE_KEY, STORAGE_KEY } from "./storage";
import { SP_NOUN } from "./words";

export const SP_VIEWS = {
  sites: {
    title: "Sites",
    intro:
      "All sites from the usage report, with their highest risk and exposure score (0 to 100, higher is more exposed). Copilot risk: broad access or Anyone links meet unlabelled files. A site not read in full has no score, never a low one; its Exposure cell says why.",
    noun: SP_NOUN.site,
    columns: [
      RISK_COLUMN, col("site", "Site", "text", true), col(EXPOSURE_KEY, "Exposure", "number"), col(COPILOT_KEY, "Copilot risk"), col("owners", "Owners"), col("label", "Site label"), col("lastActivity", "Last activity", "date"),
      col(STORAGE_KEY, "Storage", "bytes"), col("anyone", "Anyone links", "number"), col("organisation", "Organisation links", "number"),
      col("read", "Readable", "readability"), col(SCANNED_KEY, "Scanned", "scan"),
    ],
  },
  // After Sites: both sit under "Inventory" in the navigation, and a subsection's views are consecutive.
  storage: {
    title: "Storage",
    intro:
      `Storage used and last activity of every site, from the usage report. Inactive: no activity for ${LIMITS.inactiveDays} days. A site the report gives no storage for shows “Not available”, never 0. The usage report has no archive state, so archived sites are not shown apart.`,
    noun: SP_NOUN.site,
    columns: [RISK_COLUMN, col("site", "Site", "text", true), col(STORAGE_KEY, "Storage", "bytes"), col("lastActivity", "Last activity", "date"), col(INACTIVE_KEY, "Inactive")],
  },
  links: {
    title: "Sharing links",
    intro: "Links on items in the sites this account could read, one row per site. Expand a site to see each link.",
    noun: SP_NOUN.link,
    columns: [RISK_COLUMN, col("item", "Item", "text", true), col("site", "Site"), col("scope", "Who can open"), col("type", "Type"), col("expires", "Expires", "date")],
    group: { title: "site", tag: ["scope", "type"], tagLabel: "Links", noun: SP_NOUN.site },
  },
  access: {
    title: "Broad access",
    intro: "“Everyone”, “Everyone except external users” and groups with access to a site, one row per site. Expand a site to see each grant.",
    noun: SP_NOUN.grant,
    columns: [RISK_COLUMN, col("site", "Site", "text", true), col("who", "Who"), col("kind", "Kind"), col("members", "Members", "number"), col("role", "Role")],
    group: { title: "site", tag: ["kind"], tagLabel: "Grants", noun: SP_NOUN.site },
  },
  labels: {
    title: "File labels",
    intro: "Files with and without a sensitivity label, counted by search in each readable site. Files counts Office files and PDFs, the types SharePoint can label; other documents are counted apart.",
    noun: SP_NOUN.site,
    columns: [
      RISK_COLUMN, col("site", "Site", "text", true), col("files", "Files", "number"), col("unlabelled", "Unlabelled", "number"),
      col("labelledShare", "Labelled", "percent"), col("topLabels", "Most used labels"), col("otherFiles", "Cannot take a label", "number"),
    ],
  },
} satisfies Record<string, ViewDef>;

export type SpViewKey = keyof typeof SP_VIEWS;
