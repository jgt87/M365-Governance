import type { Snapshot } from "../../shared/model";

export interface Coverage {
  total: number;
  full: number;
  partial: number;
  none: number;
  errors: number;
}

export function coverage(snap: Snapshot): Coverage {
  const c: Coverage = { total: snap.sites.length, full: 0, partial: 0, none: 0, errors: snap.errors.length };
  for (const s of snap.sites) c[s.readability] += 1;
  return c;
}
