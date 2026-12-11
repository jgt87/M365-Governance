// The tenant's storage above the Storage view (todo, Governance step 9): total storage, inactive
// sites and their storage, and a cost estimate from the price per GB set in Settings, Storage. The
// sums come from the server (tenantStorage over every row of the view, not only the page shown);
// the cost is worked out here, so a changed price needs no new run; it is read again when the price
// changes in Settings. No price: no cost, never 0.
import { useEffect, useState } from "react";
import { z } from "zod";
import { tenantStorageFacts, type TenantStorage } from "../../../shared/modules/sharepoint/storage";
import { viewId } from "../../../shared/registry";
import type { StoragePrice } from "../../../shared/storagePrice";
import { Fact } from "../../components/Facts";
import { api, STORAGE_PRICE_EVENT } from "../../lib/api";
import { useLoaded } from "./useLoaded";

const count = z.number().int().min(0);
const tenantStorageSchema: z.ZodType<TenantStorage> = z.object({ sites: count, bytes: z.number().min(0), unknown: count, inactive: count, inactiveBytes: z.number().min(0) });

const load = async (runId: string): Promise<{ summary: TenantStorage; price: StoragePrice | null }> => {
  const [summary, price] = await Promise.all([api.summary(runId, viewId("sharepoint", "storage"), tenantStorageSchema), api.storagePrice()]);
  return { summary, price };
};

/** The Storage view's summary: read when the run changes; a failure says so in one line, the table still shows. */
export function StorageSummary({ runId }: { runId: string }) {
  const [priceVersion, setPriceVersion] = useState(0);
  useEffect(() => {
    const on = () => setPriceVersion((v) => v + 1);
    window.addEventListener(STORAGE_PRICE_EVENT, on);
    return () => window.removeEventListener(STORAGE_PRICE_EVENT, on);
  }, []);
  const s = useLoaded(`${runId}:${priceVersion}`, () => load(runId));
  if (s.state === "error") return <p className="kit-error-text storage-summary">Could not read the storage summary: {s.message}</p>;
  if (s.state === "loading") return <p className="kit-muted storage-summary" role="status">Reading the storage summary…</p>;
  return (
    <dl aria-label="Storage summary" className="kit-dl storage-summary">
      {tenantStorageFacts(s.value.summary, s.value.price).map(([label, text]) => (
        <Fact key={label} label={label}>{text}</Fact>
      ))}
    </dl>
  );
}
