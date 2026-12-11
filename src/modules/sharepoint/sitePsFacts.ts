// A site's PowerShell facts (Get-SPOSite, D-026) in the item panel, as label and text pairs. Pure.
// Never read (or a run before D-026): "Not available"; no session: PS_NOT_CONNECTED; a failed read:
// "Not readable" with the reason. A value this version does not know shows "Not available", never a
// safe value. Values kept from an earlier run show their own read date (D-025).
import { BASELINE } from "../../../shared/modules/tenant/baseline";
import type { SitePs } from "../../../shared/modules/sharepoint/model";
import { LOCK_WORD, PS_FACT_LABEL, YES_NO_WORD } from "../../../shared/modules/sharepoint/words";
import { NOT_AVAILABLE, PS_NOT_CONNECTED, SHARING_WORD, STATUS_WORD, UNMANAGED_WORD } from "../../../shared/modules/tenant/words";
import { formatDateTime } from "../../lib/format";

const LABELS = [PS_FACT_LABEL.sharing, PS_FACT_LABEL.tenantSharing, BASELINE.unmanagedDevices.setting, PS_FACT_LABEL.lockState, PS_FACT_LABEL.restricted];

const word = <T extends string>(v: T | null, words: Partial<Record<T, string>>): string => (v === null ? NOT_AVAILABLE : (words[v] ?? v));

const yesNo = (v: boolean | null) => (v === null ? NOT_AVAILABLE : v ? YES_NO_WORD.yes : YES_NO_WORD.no);

/** What the read itself says: its date, or why there are no values. */
function readText(ps: SitePs | undefined): string {
  if (!ps) return NOT_AVAILABLE;
  if (ps.state === "notConnected") return PS_NOT_CONNECTED;
  if (ps.state === "notReadable") return ps.note ? `${STATUS_WORD.unreadable}. ${ps.note}` : STATUS_WORD.unreadable;
  return ps.readAt ? formatDateTime(ps.readAt) : NOT_AVAILABLE;
}

/** The values, or the one word every fact shows when PowerShell gave none. */
function values(ps: SitePs | undefined): string[] {
  if (ps?.state !== "read") {
    const all = !ps ? NOT_AVAILABLE : ps.state === "notConnected" ? PS_NOT_CONNECTED : STATUS_WORD.unreadable;
    return LABELS.map(() => all);
  }
  return [word(ps.sharing, SHARING_WORD), word(ps.tenantSharing, SHARING_WORD), word(ps.unmanagedDevices, UNMANAGED_WORD), word(ps.lockState, LOCK_WORD), yesNo(ps.restricted)];
}

export function sitePsFacts(ps: SitePs | undefined): [string, string][] {
  const v = values(ps);
  return [[PS_FACT_LABEL.readAt, readText(ps)], ...LABELS.map((l, i): [string, string] => [l, v[i]!])];
}
