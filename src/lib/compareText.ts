// The line under the changes view's title: what the run is compared with, or why nothing is.
import type { RunDetail } from "../../shared/model";
import { formatDateTime } from "./format";

export function compareText(c: RunDetail["compare"]): string {
  if (c.status === "unfinished") return "This run has not ended: changes show when it ends.";
  if (c.status === "first" || !c.startedAt) return "No earlier finished run of this tenant: there is nothing to compare with yet.";
  return `Compared with the run of ${formatDateTime(c.startedAt)}.`;
}
