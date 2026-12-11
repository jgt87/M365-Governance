// The item report: one self-contained HTML file for one item (a SharePoint site) from a stored
// run, for its owner. The operator uploads it to the site's Site Pages or sends it; the tool never
// uploads it (D-006). SharePoint shows such a page in a frame without network access, so the file
// holds everything: no scripts, no links to load, every tenant value escaped at this sink.
import { CELL_TEXT, NUMERIC } from "./cellText";
import { sortByRisk, type ItemFinding } from "./findings";
import { formatCount, formatDateTime, formatNumber } from "./format";
import { RISK_LEVELS, type Readability, type RiskLevel } from "./model";
import { FINDING_KEY, FINDINGS_VIEW, ruleFor, VIEW_DEFS } from "./registry";
import type { Row } from "./rows";
import { RISK_KEY, type ColumnDef, type ViewDef } from "./viewDefs";
import { READABILITY_WORD, RISK_WORD } from "./words";

/** Rows per view in one file; SharePoint takes HTML pages up to 10 MB. */
export const REPORT_MAX_ROWS = 2000;

export interface ReportView {
  def: ViewDef;
  /** The first REPORT_MAX_ROWS rows of the item in this view. */
  rows: Row[];
  /** All rows of the item in this view. */
  total: number;
}

export interface ReportInput {
  runId: string;
  tenantDomain: string;
  runStartedAt: string;
  title: string;
  readability: Readability;
  scannedAt: string | null;
  findings: ItemFinding[];
  views: ReportView[];
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text for HTML content and quoted attributes. */
export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

const badge = (level: RiskLevel | null): string =>
  level ? `<span class="risk risk--${level}">${RISK_WORD[level]}</span>` : "";

function findingRow(f: ItemFinding): string {
  const rule = ruleFor(f.module, f.kind);
  const cells = [badge(f.level), esc(rule?.title ?? f.kind), esc(rule?.why ?? ""), esc(f.target), formatNumber(f.count)];
  return `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
}

/** A findings view column's label, so the report and the table name a column the same. */
const label = (key: string): string => VIEW_DEFS[FINDINGS_VIEW]!.columns.find((c) => c.key === key)?.label ?? key;

function findingsPart(findings: ItemFinding[]): string {
  if (!findings.length) return `<h2>Findings</h2><p>No findings.</p>`;
  const counts = RISK_LEVELS.map((l) => `${badge(l)} ${formatNumber(findings.filter((f) => f.level === l).length)}`).join(" ");
  const head = [label(RISK_KEY), label(FINDING_KEY), "Why it matters", label("target"), label("count")].map((h) => `<th>${esc(h)}</th>`).join("");
  const body = sortByRisk(findings).map(findingRow).join("");
  return `<h2>Findings</h2><p class="counts">${counts}</p><table class="findings"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

/** A cell's class: numbers right-aligned, as in the dashboard. */
const cls = (c: ColumnDef): string => (NUMERIC.has(c.format) ? ` class="num"` : "");

function viewRow(def: ViewDef, r: Row): string {
  const cells = def.columns.map((c) => {
    const text = c.format === "risk" ? badge(r.level) : esc(CELL_TEXT[c.format](r.cells[c.key] ?? null, r));
    return `<td${cls(c)}>${text}</td>`;
  });
  return `<tr>${cells.join("")}</tr>`;
}

// design: no view intro here; the dashboard's intros speak of expanding and filtering rows.
function viewPart(v: ReportView): string {
  const head = v.def.columns.map((c) => `<th${cls(c)}>${esc(c.label)}</th>`).join("");
  const more = v.total > v.rows.length
    ? `<p class="note">The first ${formatNumber(v.rows.length)} of ${formatCount(v.total, v.def.noun)}. Ask the administrator for the full list.</p>`
    : "";
  const body = v.rows.map((r) => viewRow(v.def, r)).join("");
  return `<h2>${esc(v.def.title)}</h2>${more}<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

/** A warning when the item was not read in full: silence must not read as safe. */
function readNote(r: Readability): string {
  if (r === "full") return "";
  return `<p class="note"><strong>${READABILITY_WORD[r]}.</strong> Parts of this could not be read, so a missing finding does not mean there is no risk.</p>`;
}

const STYLE = `body{font:14px/1.5 "Segoe UI",system-ui,sans-serif;color:#1f1f1f;background:#fff;margin:0 auto;max-width:1100px;padding:24px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 6px}.muted{color:#616161}
.note{background:#f5f5f5;border-left:3px solid #8a8a8a;padding:8px 12px}
table{border-collapse:collapse;width:100%;margin-top:8px}th,td{border-bottom:1px solid #e0e0e0;padding:6px 8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
th{background:#fafafa;font-weight:600;white-space:nowrap}.num,.findings :is(td,th):last-child{text-align:right;font-variant-numeric:tabular-nums}.risk{border-radius:4px;padding:1px 6px;font-size:12px;font-weight:600;white-space:nowrap}
.risk--high{background:#fde7e9;color:#a4262c}.risk--medium{background:#fff4ce;color:#7a5b00}.risk--low{background:#f0f0f0;color:#424242}
@media print{body{padding:0}.note{border-color:#000}}`;

/** The whole file. Every value from the tenant passes esc(). */
export function itemReport(r: ReportInput): string {
  const facts = [
    `Tenant: ${esc(r.tenantDomain)}`,
    `Run: ${esc(formatDateTime(r.runStartedAt))}`,
    `Read at: ${esc(r.scannedAt ? formatDateTime(r.scannedAt) : READABILITY_WORD.pending)}`,
  ].join(" · ");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(r.title)}: risk report</title><style>${STYLE}</style></head>
<body><h1>${esc(r.title)}</h1><p class="muted">${facts}</p>
<p class="note">This report shows the state at the time of the run above; it does not update. It names files, links and people: keep it readable for the owners only.</p>
${readNote(r.readability)}${findingsPart(r.findings)}${r.views.map(viewPart).join("\n")}
<p class="muted">Made by M365 Governance, read-only, from run ${esc(r.runId)}.</p></body></html>
`;
}

/** "Finance-team-2026-12-01T09-00-00Z.html": letters, digits and dashes only. */
export function reportFileName(title: string, runId: string): string {
  return `${title}-${runId}`.replace(/[^A-Za-z0-9-]+/g, "-").replace(/-{2,}/g, "-").slice(0, 120) + ".html";
}