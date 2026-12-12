// The runs of the current tenant only (D-027): after a switch of tenant the app shows nothing of the
// tenant it left. The run files stay on disk, and come back when the operator switches back to that
// tenant. When no tenant is known (no tenant ID set and nobody signed in), every run shows, as before.
import { UnknownRunError, type RunSource } from "./runStore";

export function tenantRuns(source: RunSource, tenantId: () => string | null): RunSource {
  const ofTenant = (id: string, demo = false): boolean => {
    const t = tenantId();
    return demo || t === null || source.get(id).meta().tenantId.toLowerCase() === t.toLowerCase();
  };
  return {
    list: () => {
      const all = source.list();
      return { ...all, items: all.items.filter((s) => ofTenant(s.id, s.demo)) };
    },
    get: (id) => {
      const run = source.get(id);
      if (!ofTenant(id, run.meta().demo)) throw new UnknownRunError("No such run for this tenant.");
      return run;
    },
  };
}
