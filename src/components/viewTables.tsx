// One entry per view: its rows and columns. Total over ViewId, so a new view needs an entry.
import type { Snapshot } from "../../shared/model";
import type { Finding } from "../../shared/riskModel";
import { formatBytes, formatDate, formatNumber, formatPercent } from "../lib/format";
import { accessRows, findingRows, labelRows, linkRows, siteRows, type Row } from "../lib/tableModel";
import { NOUN, READABILITY_WORD, RISK_WORD, type ViewId } from "../lib/wording";
import type { Column } from "./DataTable";
import { RiskBadge, UnreadableBadge } from "./RiskBadge";

export interface ViewTable {
  title: string;
  intro: string;
  rows: (snap: Snapshot, findings: Finding[]) => Row[];
  columns: Column[];
  noun: string;
}

const risk: Column = { key: "risk", label: "Risk", render: (r) => <RiskBadge level={r.level} /> };
const num = (key: string, label: string, fmt: (v: number) => string = formatNumber): Column => ({
  key, label, num: true, render: (r) => (typeof r.cells[key] === "number" ? fmt(r.cells[key] as number) : formatNumber(null)),
});
const date = (key: string, label: string): Column => ({ key, label, num: true, render: (r) => formatDate(r.cells[key] as string | null) });
const text = (key: string, label: string, opens = false): Column => ({ key, label, opens });

export const VIEW_TABLES: Record<ViewId, ViewTable> = {
  findings: {
    title: "Findings",
    intro: "Every finding in this snapshot, highest risk first. Open a row to see the site.",
    rows: findingRows,
    columns: [risk, text("finding", "Finding", true), text("site", "Site"), text("target", "Where"), num("count", "Count")],
    noun: NOUN.finding,
  },
  sites: {
    title: "Sites",
    intro: "All sites from the usage report, with their highest risk.",
    rows: siteRows,
    columns: [
      risk, text("site", "Site", true), text("owners", "Owners"), text("label", "Site label"), date("lastActivity", "Last activity"),
      num("storage", "Storage", formatBytes), num("anyone", "Anyone links"), num("organisation", "Organisation links"),
      { key: "read", label: "Readable", render: (r) => (r.cells.read === READABILITY_WORD.none ? <UnreadableBadge /> : r.cells.read) },
    ],
    noun: NOUN.site,
  },
  links: {
    title: "Sharing links",
    intro: "Links on items in the sites this account could read.",
    rows: linkRows,
    columns: [risk, text("item", "Item", true), text("site", "Site"), text("scope", "Who can open"), text("type", "Type"), date("expires", "Expires")],
    noun: NOUN.link,
  },
  access: {
    title: "Broad access",
    intro: "“Everyone”, “Everyone except external users” and groups with access to a site.",
    rows: accessRows,
    columns: [risk, text("site", "Site", true), text("who", "Who"), text("kind", "Kind"), num("members", "Members"), text("role", "Role")],
    noun: NOUN.grant,
  },
  labels: {
    title: "File labels",
    intro: "Files with and without a sensitivity label, counted by search in each readable site.",
    rows: labelRows,
    columns: [
      risk, text("site", "Site", true), num("files", "Files"), num("unlabelled", "Unlabelled"),
      num("labelledShare", "Labelled", (v) => formatPercent(v, 1)), text("topLabels", "Most used labels"),
    ],
    noun: NOUN.site,
  },
};

/** CSV cell for a column: the risk as a word, other cells as their raw value. */
export function csvValue(row: Row, key: string): string | number | null {
  if (key === "risk") return row.level ? RISK_WORD[row.level] : null;
  return row.cells[key] ?? null;
}
