// The server's module registry, total over ModuleId: a module that has no collector does not
// compile. Sign-in scopes follow from the modules that are on (modules item 3).
import type { ModuleId } from "../../shared/model";
import type { Collector } from "./collector";
import { licensesCollector } from "./licenses";
import { sharepointCollector } from "./sharepoint";

export const COLLECTORS: Record<ModuleId, Collector> = { sharepoint: sharepointCollector, licenses: licensesCollector };

/** The Graph scopes of these modules, each once, in a fixed order. */
export function scopesFor(modules: readonly ModuleId[]): string[] {
  return [...new Set(modules.flatMap((m) => COLLECTORS[m].graphScopes))].sort();
}
