import type { Snapshot } from "../../shared/model";
import { coverage } from "../lib/coverage";
import { formatCount, formatDateTime } from "../lib/format";
import { NOUN } from "../lib/wording";

/** One banner above the views: what this snapshot is, and what it could not read (D-005). */
export function CoverageNotice({ snapshot }: { snapshot: Snapshot }) {
  const c = coverage(snapshot);
  const gaps = c.none + c.partial > 0;
  return (
    <div className={`kit-notice${gaps ? " kit-notice--warn" : ""}`} role={gaps ? "status" : undefined}>
      <div>
        <p className="kit-notice__title">
          {snapshot.demo ? "Demo data: a fictional tenant. " : ""}
          {snapshot.tenant.domain}, {formatDateTime(snapshot.startedAt)}
        </p>
        <p>
          {formatCount(c.total, NOUN.site)}: {c.full} read in full
          {c.partial ? `, ${c.partial} partly` : ""}
          {c.none ? `, ${c.none} not readable. Sharing on sites that are not readable is unknown; this does not mean it is safe.` : "."}
          {c.errors ? ` ${formatCount(c.errors, NOUN.readError)} recorded.` : ""}
        </p>
      </div>
    </div>
  );
}
