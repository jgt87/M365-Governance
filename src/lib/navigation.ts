// The side menu by the modules that are on: the views of a module that is off are not shown; the
// views of every module (findings, changes) always are.
import type { ModuleId } from "../../shared/model";
import { viewModule, type ViewId } from "../../shared/registry";

export const viewsOn = <V extends { id: ViewId }>(views: readonly V[], on: readonly ModuleId[]): V[] =>
  views.filter((v) => {
    const m = viewModule(v.id);
    return m === null || on.includes(m);
  });
