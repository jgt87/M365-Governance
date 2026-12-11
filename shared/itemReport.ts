// The item report: one self-contained HTML file for one item (a SharePoint site) from a stored
// run, for its owner. The operator uploads it to the site's Site Pages or sends it; the tool never
// uploads it (D-006). SharePoint shows such a page in a frame without network access, so the file
// holds everything: no scripts, nothing to load, every tenant value escaped at this sink. Its only
// links are https addresses in the tenant (folders of listed files), opened by the reader.
import { CELL_TEXT, NUMERIC } from "./cellText";
import { sortByRisk, type ItemFinding } from "./findings";
import { formatCount, formatDateTime, formatNumber } from "./format";
import { groupSummary, type ItemSection, type SectionCell, type SectionGroup } from "./itemSections";
import { RISK_LEVELS, type Readability, type RiskLevel } from "./model";
import { FINDING_KEY, FINDINGS_VIEW, ruleFor, VIEW_DEFS } from "./registry";
import type { Row } from "./rows";
import { RISK_KEY, type ColumnDef, type ViewDef } from "./viewDefs";
import { NOUN, READABILITY_WORD, RISK_WORD } from "./words";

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
  /** The module's extra groups for the item (ModuleDef.sections). */
  sections: ItemSection[];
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
  // One framed group per level, the number with its noun: "High · 1 finding", never a bare number.
  const counts = RISK_LEVELS.map((l) => `<li class="count">${badge(l)}<span class="count__n">${formatCount(findings.filter((f) => f.level === l).length, NOUN.finding)}</span></li>`).join("");
  const head = [label(RISK_KEY), label(FINDING_KEY), "Why it matters", label("target"), label("count")].map((h) => `<th>${esc(h)}</th>`).join("");
  const body = sortByRisk(findings).map(findingRow).join("");
  return `<h2>Findings</h2><ul aria-label="Findings by risk" class="counts">${counts}</ul><table class="findings"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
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

function sectionCell(c: SectionCell): string {
  return `<td>${c.href ? `<a href="${esc(c.href)}" rel="noreferrer" target="_blank">${esc(c.text)}</a>` : esc(c.text)}</td>`;
}

/** One group: a <details> row that opens to its rows (no script), or a plain row with none kept. */
function sectionGroup(s: ItemSection, g: SectionGroup): string {
  const summary = `<span class="group__label">${esc(g.label)}</span> <span class="muted">${esc(groupSummary(g, s.noun))}</span>`;
  if (g.rows.length === 0) return `<div class="group group--empty">${summary}</div>`;
  const head = s.columns.map((c) => `<th>${esc(c)}</th>`).join("");
  const body = g.rows.map((r) => `<tr>${r.map(sectionCell).join("")}</tr>`).join("");
  return `<details class="group"><summary>${summary}</summary><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></details>`;
}

function sectionPart(s: ItemSection): string {
  if (s.groups.length === 0) return "";
  return `<h2>${esc(s.title)}</h2><p class="muted">${esc(s.intro)}</p>${s.groups.map((g) => sectionGroup(s, g)).join("")}`;
}

/** A warning when the item was not read in full: silence must not read as safe. */
function readNote(r: Readability): string {
  if (r === "full") return "";
  return `<p class="note"><strong>${READABILITY_WORD[r]}.</strong> Parts of this could not be read, so a missing finding does not mean there is no risk.</p>`;
}

/**
 * The report's colours: always light, with the blue palette, whatever the reader's or SharePoint's
 * mode (operator, 11 Dec 2026). Values from the light block of src/styles/kit/tokens-blue.css and the
 * light risk colours of src/styles/theme.css; itemReport.test.ts holds them equal to those files.
 */
export const REPORT_COLOURS = {
  "--kit-accent": "#10069f",
  "--kit-accent-soft": "#e5f6fc",
  "--kit-on-accent": "#ffffff",
  "--kit-gradient-from": "#007fa9",
  "--kit-gradient-to": "#10069f",
  "--kit-bg": "#f5f5f6",
  "--kit-surface": "#ffffff",
  "--kit-surface-2": "#edeeee",
  "--kit-border": "#d6d7d9",
  "--kit-text": "#000000",
  "--kit-text-muted": "#5a5b5e",
  "--risk-high": "#b42318",
  "--risk-high-soft": "#fbe9e7",
  "--risk-medium": "#8a5a00",
  "--risk-medium-soft": "#fbf1dc",
  "--risk-low": "#5a5f66",
  "--risk-low-soft": "#ececee",
} as const;

const COLOURS = Object.entries(REPORT_COLOURS).map(([k, v]) => `${k}:${v}`).join(";");

// design: the header band uses the kit's one gradient, as the dashboard's header does in the blue palette.
const STYLE = `:root{color-scheme:light;${COLOURS}}
body{font:14px/1.5 "Segoe UI",system-ui,sans-serif;color:var(--kit-text);background:var(--kit-bg);margin:0}
.band{background:linear-gradient(45deg,var(--kit-gradient-from) 0%,var(--kit-gradient-to) 100%);color:var(--kit-on-accent);padding:16px 24px}
.band h1{font-size:22px;margin:0 0 4px}.band p{margin:0}
main{background:var(--kit-surface);margin:0 auto;max-width:1100px;padding:8px 24px 24px}
h2{font-size:17px;margin:28px 0 6px;color:var(--kit-accent)}.muted{color:var(--kit-text-muted)}
.note{background:var(--kit-accent-soft);border-left:3px solid var(--kit-accent);padding:8px 12px}
table{border-collapse:collapse;width:100%;margin-top:8px}th,td{border-bottom:1px solid var(--kit-border);padding:6px 8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
th{background:var(--kit-surface-2);font-weight:600;white-space:nowrap}.num,.findings :is(td,th):last-child{text-align:right;font-variant-numeric:tabular-nums}
.counts{display:flex;flex-wrap:wrap;gap:16px;list-style:none;margin:12px 0 20px;padding:0}
.count{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--kit-border);border-radius:6px;padding:4px 12px 4px 4px;background:var(--kit-surface)}
.count__n{font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.group{border-bottom:1px solid var(--kit-border);padding:6px 8px}.group summary{cursor:pointer}.group__label{font-weight:600}
.group table{margin:4px 0 8px}a{color:var(--kit-accent)}
.risk{border-radius:4px;padding:1px 6px;font-size:12px;font-weight:600;white-space:nowrap}
.risk--high{background:var(--risk-high-soft);color:var(--risk-high)}.risk--medium{background:var(--risk-medium-soft);color:var(--risk-medium)}.risk--low{background:var(--risk-low-soft);color:var(--risk-low)}
@media print{.band{background:none;color:var(--kit-text);padding:0}main{padding:0}.note{border-color:var(--kit-text)}}`;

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
<meta name="color-scheme" content="light">
<title>${esc(r.title)}: risk report</title><style>${STYLE}</style></head>
<body><header class="band"><h1>${esc(r.title)}</h1><p>${facts}</p></header><main>
<p class="note">This report shows the state at the time of the run above; it does not update. It names files, links and people: keep it readable for the owners only.</p>
${readNote(r.readability)}${findingsPart(r.findings)}${r.views.map(viewPart).join("\n")}${r.sections.map(sectionPart).join("\n")}
<p class="muted">Made by M365 Governance, read-only, from run ${esc(r.runId)}.</p></main></body></html>
`;
}

/** "Finance-team-2026-12-01T09-00-00Z.html": letters, digits and dashes only. */
export function reportFileName(title: string, runId: string): string {
  return `${title}-${runId}`.replace(/[^A-Za-z0-9-]+/g, "-").replace(/-{2,}/g, "-").slice(0, 120) + ".html";
}