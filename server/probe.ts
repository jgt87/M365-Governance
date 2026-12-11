// Tests the other list sources of the modules that are on (Collector.probes): the first page of
// each, GET only (D-006). The answer holds the status and the count, never names or addresses, so
// it can be pasted into a message.
import type { ModuleId } from "../shared/model";
import { HttpError, type ReadOnlyClient } from "./graph/client";
import type { Collector } from "./modules/collector";

export interface ProbeResult {
  module: ModuleId;
  name: string;
  /** HTTP status; null when no request was sent or no answer came. */
  status: number | null;
  /** Items on the first page; null when it failed. */
  count: number | null;
  /** True when Graph has a next page. */
  more: boolean;
  /** Graph's error text when it failed. */
  error: string | null;
}

type Page = { value?: unknown[]; "@odata.nextLink"?: string };

export async function runProbes(client: ReadOnlyClient, modules: readonly ModuleId[], collectors: Record<ModuleId, Collector>): Promise<ProbeResult[]> {
  const out: ProbeResult[] = [];
  for (const module of modules) {
    for (const p of collectors[module].probes ?? []) {
      try {
        const page = await client.get<Page>("graph", p.url);
        out.push({ module, name: p.name, status: 200, count: page.value?.length ?? 0, more: Boolean(page["@odata.nextLink"]), error: null });
      } catch (err) {
        out.push({ module, name: p.name, status: err instanceof HttpError ? err.status : null, count: null, more: false, error: (err instanceof Error ? err.message : String(err)).slice(0, 300) });
      }
    }
  }
  return out;
}
