// A view's summary over all its rows (ModuleDef.summaries): the module computes it from the cells
// of every row the view holds, so it covers the whole run, not the page the dashboard shows. The
// SharePoint Sites view gives the tenant exposure score this way (todo, Governance step 4).
import { moduleDef, viewModule, VIEW_IDS, type ViewId } from "../shared/registry";
import type { Row } from "../shared/rows";
import { RISK_KEY } from "../shared/viewDefs";
import type { RunDb } from "./store/runDb";

/** The summary of a module view, or undefined when the view has none (the route answers 404). */
export function viewSummary(run: Pick<RunDb, "eachRow">, view: ViewId): unknown {
  const module = VIEW_IDS.includes(view) ? viewModule(view) : null;
  const summarize = module ? moduleDef(module).summaries?.[view.slice(module.length + 1)] : undefined;
  if (!summarize) return undefined;
  const cells: Row["cells"][] = [];
  for (const row of run.eachRow({ view, text: "", levels: [], sort: RISK_KEY, dir: "desc" })) cells.push(row.cells);
  return summarize(cells);
}
