// Golden test for the move to modules (tasks/todo.md, modules item 6): the rows and findings the
// SharePoint code builds for the demo tenant, as plain tuples, hashed. The hashes were taken
// before the move. Intended changes are undone in `canon` and named here, nowhere else:
// - a row's `siteId` is now `itemId`;
// - a findings row's key starts with "sharepoint:", and its cell "site" is now "item";
// - the site label against the files' labels makes the findings in NEW_KINDS, and so do the site's
//   PowerShell facts (D-026: sharing above the tenant's, locked, Anyone links without restricted access);
// - a labels row has the cell "otherFiles" (files that cannot take a label);
// - a sites row has the cells "exposure" and "copilot" (exposure score, Copilot risk; todo step 4).
// The Storage view (todo step 9) is new and left out of VIEWS; it changed no hash here.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { findingRows, levelRank, topLevel, type Row } from "../../rows";
import { demoTenant } from "./demo";
import { COPILOT_KEY, EXPOSURE_KEY } from "./exposure";
import { bundlesOf } from "./model";
import { rowsForBundle } from "./rows";
import { RULES } from "./rules";

const VIEWS = ["sites", "links", "access", "labels"] as const;
const START = Date.parse("2026-12-01T09:00:00Z");
/** Finding kinds added after the move. */
const NEW_KINDS = new Set(["siteLabelBelowFiles", "siteLabelAboveFiles", "siteAllowsAnyone", "siteLocked", "anyoneWithoutRestriction"]);

/** A row as a tuple: key, item id, level, cells sorted by key. */
function canon(r: Row): unknown[] {
  return [r.key, r.itemId, r.level, Object.entries(r.cells).sort(([a], [b]) => a.localeCompare(b))];
}

/** A findings row in its shape before the move. */
function oldFinding(r: Row): Row {
  const { item, ...cells } = r.cells;
  return { ...r, key: r.key.replace(/^sharepoint:/, ""), cells: { ...cells, site: item ?? null } };
}

function golden(seed: number): string {
  const t = demoTenant(seed, START, 40);
  const now = Date.parse(t.startedAt);
  const out = bundlesOf(t).map((b) => {
    const built = rowsForBundle(b, now);
    const findings = built.findings.filter((f) => !NEW_KINDS.has(f.kind));
    // The site row's level comes from the findings without the new kinds.
    const level = topLevel(findings);
    const rows = {
      ...built.rows,
      sites: built.rows.sites.map((r) => {
        const { [EXPOSURE_KEY]: _score, [COPILOT_KEY]: _copilot, ...cells } = r.cells;
        return { ...r, level, cells: { ...cells, risk: levelRank(level) } };
      }),
      labels: built.rows.labels.map((r) => ({ ...r, cells: Object.fromEntries(Object.entries(r.cells).filter(([k]) => k !== "otherFiles")) })),
    };
    const fRows = findingRows("sharepoint", findings, b.site.title, RULES).map(oldFinding);
    return [findings.map((f) => [f.id, f.kind, f.level, f.target, f.count]), [fRows.map(canon), ...VIEWS.map((v) => rows[v].map(canon))]];
  });
  return createHash("sha256").update(JSON.stringify(out)).digest("hex").slice(0, 16);
}

describe("golden rows and findings (SharePoint, demo tenant)", () => {
  it("are the same as before the move to modules", () => {
    // 2026-12-11: "Not scanned yet" became "Scan due" (finding title and readability word); with the
    // old words the hashes were still 87be9af3e1b8ff34, 3e6343eaa0779a85, 6a67c3b282a45f50.
    expect([1, 7, 42].map(golden)).toEqual(["cf94e97d1a4dace6", "c085ca94e0e1e604", "32de9c49501305fc"]);
  });
});
