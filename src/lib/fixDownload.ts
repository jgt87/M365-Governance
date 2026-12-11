// The two downloads of the picked findings (D-016): the action list (CSV) and the fix script
// (.ps1). Each picked item is read once, the way its panel reads it; the files are built from the
// shared fix modules. The reader is passed in, so the tests run without a server.
import { findingKey, type Finding } from "../../shared/findings";
import { MODULE_FIXES } from "../../shared/fixRegistry";
import { actionListCsv, actionsFor, fixFileName, type FixInput } from "../../shared/fixes";
import { fixScript } from "../../shared/fixScript";
import type { ModuleId } from "../../shared/model";
import { pickedItems, type Selection } from "./findingSelection";

/** Reads one item: its stored record and its findings. */
export type ItemReader = (module: ModuleId, itemId: string) => Promise<{ bundle: unknown; findings: Finding[] }>;

/** Items read at the same time. */
const POOL = 4;

/**
 * The picked findings with their items, item by item in pick order and in each item's own order.
 * `missing` counts picked findings the item no longer has (a row built under other rules).
 */
export async function gatherInputs(sel: Selection, read: ItemReader): Promise<{ inputs: FixInput[]; missing: number }> {
  const items = pickedItems(sel);
  const out: FixInput[][] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      const { item, keys } = items[i]!;
      const d = await read(item.module, item.itemId);
      const wanted = new Set(keys);
      out[i] = d.findings.filter((f) => wanted.has(findingKey(item.module, f.id))).map((finding) => ({ module: item.module, finding, itemTitle: item.title, bundle: d.bundle }));
    }
  };
  await Promise.all(Array.from({ length: Math.min(POOL, items.length) }, worker));
  const inputs = out.flat();
  return { inputs, missing: sel.size - inputs.length };
}

export interface DownloadFile {
  name: string;
  type: string;
  text: string;
}

export function actionListFile(runId: string, inputs: FixInput[]): DownloadFile {
  return { name: fixFileName("actions", runId, "csv"), type: "text/csv;charset=utf-8", text: actionListCsv(actionsFor(inputs, MODULE_FIXES)) };
}

/** A byte order mark, so Windows PowerShell 5.1 reads the file as UTF-8 too. */
const BOM = String.fromCharCode(0xfeff);

export function fixScriptFile(run: { id: string; tenantId: string; tenantDomain: string }, inputs: FixInput[], builtAt: string): DownloadFile {
  const text = fixScript({ tenantId: run.tenantId, tenantDomain: run.tenantDomain, runId: run.id, builtAt, actions: actionsFor(inputs, MODULE_FIXES) });
  return { name: fixFileName("fixes", run.id, "ps1"), type: "text/plain;charset=utf-8", text: BOM + text };
}
