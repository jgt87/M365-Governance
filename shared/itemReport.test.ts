import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { esc, itemReport, REPORT_COLOURS, reportFileName, type ReportInput } from "./itemReport";
import type { ItemSection, SectionCell } from "./itemSections";
import { col, RISK_COLUMN } from "./viewDefs";

const HOSTILE = `<script>alert('x')</script> "a" & =1+1 ../ $(id)`;

const input = (over: Partial<ReportInput> = {}): ReportInput => ({
  runId: "2026-12-01T09-00-00Z",
  tenantDomain: "demo-tenant.example",
  runStartedAt: "2026-12-01T09:00:00Z",
  title: "Finance",
  readability: "full",
  scannedAt: "2026-12-01T09:10:00Z",
  findings: [{ id: "f1", kind: "anyoneLink", module: "sharepoint", level: "high", itemId: "s1", target: "/Shared Documents/a.xlsx", count: 2, firstSeen: null }],
  views: [{ def: { title: "Sharing links", intro: "Links.", noun: "link", columns: [RISK_COLUMN, col("file", "File")] }, rows: [{ key: "r1", module: "sharepoint", itemId: "s1", level: "high", cells: { file: "a.xlsx" } }], total: 1 }],
  sections: [],
  ...over,
});

const section = (rows: SectionCell[][], count: number): ItemSection => ({
  title: "Files that cannot take a label", intro: "Per file type.", noun: "file", columns: ["File", "Folder"],
  groups: [{ label: ".txt", count, rows }],
});

describe("item report", () => {
  it("escapes every tenant value, so a hostile name stays text", () => {
    const html = itemReport(input({
      title: HOSTILE,
      findings: [{ ...input().findings[0]!, target: HOSTILE }],
      views: [{ ...input().views[0]!, rows: [{ ...input().views[0]!.rows[0]!, cells: { file: HOSTILE } }] }],
    }));
    expect(html).not.toContain("<script>");
    expect(html).toContain(esc(HOSTILE));
    expect(esc(HOSTILE)).toBe("&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt; &quot;a&quot; &amp; =1+1 ../ $(id)");
  });

  it("holds no script and loads nothing: SharePoint shows it without network access", () => {
    const html = itemReport(input());
    expect(html).not.toMatch(/<script|<link|<img|src=|href=|@import|url\(/i);
    expect(html).toContain("default-src 'none'");
  });

  it("shows the findings, the item's rows, the run and that it does not update", () => {
    const html = itemReport(input());
    expect(html).toContain("Finance");
    expect(html).toContain("/Shared Documents/a.xlsx");
    expect(html).toContain("<h2>Sharing links</h2>");
    expect(html).toContain("a.xlsx");
    expect(html).toContain("demo-tenant.example");
    expect(html).toContain("does not update");
    // Each count says what it counts, next to its level.
    expect(html).toContain('<span class="risk risk--high">High</span><span class="count__n">1 finding</span>');
    expect(html).toContain('<span class="risk risk--low">Low</span><span class="count__n">0 findings</span>');
  });

  it("says when parts could not be read and when rows were left out", () => {
    const v = input().views[0]!;
    const html = itemReport(input({ readability: "partial", findings: [], views: [{ ...v, total: 5000 }] }));
    expect(html).toContain("a missing finding does not mean there is no risk");
    expect(html).toContain("No findings.");
    expect(html).toContain("The first 1 of 5,000 links");
  });

  it("is always light with the blue palette, the values of the kit's blue tokens and the app's risk colours", () => {
    const firstRoot = (file: string) => {
      const css = readFileSync(new URL(file, import.meta.url), "utf8");
      const block = /(^|\n):root\s*\{([\s\S]*?)\n\}/.exec(css)![2]!;
      return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]!.trim()]));
    };
    const source = { ...firstRoot("../src/styles/kit/tokens-blue.css"), ...firstRoot("../src/styles/theme.css") };
    for (const [k, v] of Object.entries(REPORT_COLOURS)) expect(`${k}: ${v}`).toBe(`${k}: ${source[k]}`);
    const html = itemReport(input());
    expect(html).toContain("color-scheme:light");
    expect(html).toContain('<meta name="color-scheme" content="light">');
  });

  it("shows a module's groups as rows that open without a script, with https links only and every value escaped", () => {
    const html = itemReport(input({ sections: [section([[{ text: HOSTILE, href: null }, { text: "/Archive", href: "https://x.sharepoint.example/sites/a/Archive" }]], 3)] }));
    expect(html).toContain("<h2>Files that cannot take a label</h2>");
    expect(html).toContain(`<details class="group"><summary><span class="group__label">.txt</span> <span class="muted">3 files, the newest 1 listed</span></summary>`);
    expect(html).toContain(`<td>${esc(HOSTILE)}</td>`);
    expect(html).toContain(`<a href="https://x.sharepoint.example/sites/a/Archive" rel="noreferrer" target="_blank">/Archive</a>`);
    expect(html).not.toContain("<script>");
    // A type with no files kept is a plain row; a section with no groups is left out.
    expect(itemReport(input({ sections: [section([], 2)] }))).toContain(`<div class="group group--empty"><span class="group__label">.txt</span> <span class="muted">2 files</span></div>`);
    expect(itemReport(input({ sections: [{ ...section([], 2), groups: [] }] }))).not.toContain("Files that cannot take a label");
  });

  it("names the file with letters, digits and dashes only", () => {
    expect(reportFileName(`Fin/ance "Team"`, "2026-12-01T09-00-00Z")).toBe("Fin-ance-Team-2026-12-01T09-00-00Z.html");
  });
});
