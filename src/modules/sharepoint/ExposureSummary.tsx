// The tenant's exposure score and its Copilot-risk sites, above the Sites view (todo step 4).
// The numbers come from the server (tenantExposure over every row of the Sites view, not only the
// page shown); this reads them and shows them.
import { z } from "zod";
import { tenantExposureFacts, type TenantExposure } from "../../../shared/modules/sharepoint/exposure";
import { viewId } from "../../../shared/registry";
import { Fact } from "../../components/Facts";
import { api } from "../../lib/api";
import { useLoaded } from "./useLoaded";

const count = z.number().int().min(0);
const tenantExposureSchema: z.ZodType<TenantExposure> = z.object({
  score: z.number().nullable(),
  scored: count,
  unscored: count,
  noScore: z.object({ none: count, pending: count, partial: count }),
  copilotRisk: count,
});

export function ExposureSummary({ summary }: { summary: TenantExposure }) {
  return (
    <dl aria-label="Exposure summary" className="kit-dl exposure-summary">
      {tenantExposureFacts(summary).map(([label, text]) => (
        <Fact key={label} label={label}>{text}</Fact>
      ))}
    </dl>
  );
}

/** The Sites view's summary: read once per run; a failure says so in one line, the table still shows. */
export function SitesSummary({ runId }: { runId: string }) {
  const s = useLoaded(runId, () => api.summary(runId, viewId("sharepoint", "sites"), tenantExposureSchema));
  if (s.state === "ready") return <ExposureSummary summary={s.value} />;
  if (s.state === "error") return <p className="kit-error-text exposure-summary">Could not read the exposure score: {s.message}</p>;
  return <p className="kit-muted exposure-summary" role="status">Reading the exposure score…</p>;
}
