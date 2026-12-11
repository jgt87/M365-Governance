// Reads what the item report needs from a stored run: the item's findings and, per view of its
// module, its rows (shared/itemReport.ts writes the file). Reads only the run file.
import { itemReport, REPORT_MAX_ROWS, type ReportView } from "../shared/itemReport";
import type { ModuleId } from "../shared/model";
import { moduleDef, VIEW_DEFS, viewId } from "../shared/registry";
import type { Row } from "../shared/rows";
import { RISK_KEY } from "../shared/viewDefs";
import type { RunDb } from "./store/runDb";

function reportView(run: RunDb, module: ModuleId, itemId: string, key: string): ReportView {
  const view = viewId(module, key);
  const rows: Row[] = [];
  let total = 0;
  for (const r of run.eachRow({ view, text: "", levels: [], sort: RISK_KEY, dir: "desc", item: { module, id: itemId } })) {
    if (total < REPORT_MAX_ROWS) rows.push(r);
    total++;
  }
  return { def: VIEW_DEFS[view]!, rows, total };
}

/** The report's HTML, or null when the run has no such item. */
export function reportFor(run: RunDb, module: ModuleId, itemId: string): { html: string; title: string } | null {
  const d = run.itemDetail(module, itemId);
  if (!d) return null;
  const meta = run.meta();
  const facts = moduleDef(module).item(d.bundle);
  const views = Object.keys(moduleDef(module).views)
    .map((k) => reportView(run, module, itemId, k))
    .filter((v) => v.total > 0);
  const html = itemReport({
    runId: meta.id, tenantDomain: meta.tenantDomain, runStartedAt: meta.startedAt, title: facts.title,
    readability: facts.readability, scannedAt: d.scannedAt, findings: d.findings, views,
    sections: moduleDef(module).sections(d.bundle),
  });
  return { html, title: facts.title };
}
