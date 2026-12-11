import type { Coverage, ModuleId, RunDetail } from "../../shared/model";
import { MODULES } from "../../shared/registry";
import { coverageText, hasGaps } from "../lib/coverageText";
import { formatDateTime } from "../lib/format";
import { RequestFailures } from "./RequestFailures";

const STATE_TEXT: Record<RunDetail["state"], string> = { done: "", running: " (running)", stopped: " (stopped before the end)" };

/** One banner above the views: what this run is, and what it could not read (D-005). */
export function CoverageNotice({ run }: { run: RunDetail }) {
  const parts = (Object.entries(run.coverage) as [ModuleId, Coverage][]).map(([m, c]) => ({ m, c }));
  const gaps = parts.some((p) => hasGaps(p.c));
  return (
    <div className={`kit-notice${gaps ? " kit-notice--warn" : ""}`} role={gaps ? "status" : undefined}>
      <div>
        <p className="kit-notice__title">
          {run.demo ? "Demo data: a fictional tenant. " : ""}
          {run.tenantDomain}, {formatDateTime(run.startedAt)}
          {run.scope === "selected" ? ", selected items" : ""}
          {STATE_TEXT[run.state]}
        </p>
        {parts.map(({ m, c }) => (
          <p key={m}>{parts.length > 1 ? `${MODULES[m].title}: ` : ""}{coverageText(c, MODULES[m].itemNoun)}</p>
        ))}
        <RequestFailures requests={run.requests} />
      </div>
    </div>
  );
}
