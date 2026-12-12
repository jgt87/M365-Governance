// OneDrive collector: every OneDrive in the OneDrive usage report (180 days), with its owner's
// account from the directory. One pass in layer 1; layer 2 has nothing left. GET only through the
// ReadOnlyClient (D-006). Permissions checked on Microsoft Learn 2026-12-12.
import type { CollectError } from "../../../shared/model";
import { oneDriveBundle, type OneDrive } from "../../../shared/modules/onedrive/model";
import { GRAPH as G, HttpError, type ReadOnlyClient } from "../../graph/client";
import { errorMessage, type Collector, type ModuleRun } from "../collector";
import { namesConcealed, urlKey } from "../sharepoint/collectors/sites";
import { isConcealed, ownerOf, readDirectory, type Directory } from "./owners";
import { reportRows, type OneDriveRow } from "./report";

// Graph scope URIs are the resource address and the permission name.
const GRAPH_SCOPES = [
  // The OneDrive usage report; the account also needs a role that may read usage reports.
  `${G}/Reports.Read.All`,
  // Whether the report setting hides owner names (admin/reportSettings).
  `${G}/ReportSettings.Read.All`,
  // The owners' accounts: enabled, guest. Without it, owner account shows "Not available".
  `${G}/User.Read.All`,
] as const;

const PHASE = "Reading OneDrives";

/** A count the report gives as a whole number at or above zero; anything else is unknown. */
const whole = (v: number | null | undefined): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
const size = (v: number | null | undefined): number | null => (typeof v === "number" && v >= 0 ? v : null);
const text = (v: string | null | undefined): string | null => v?.trim() || null;

/** The report's address, only when it reads as one (a hidden address is a hash). */
const addressOf = (v: string | null): string | null => (v?.startsWith("https://") ? v : null);

/** One report row as a OneDrive; null when the row names neither an address nor an owner. */
export function toOneDrive(r: OneDriveRow, settingOn: boolean, directory: Directory | null): OneDrive | null {
  const raw = text(r.siteUrl);
  const upn = text(r.ownerPrincipalName);
  const key = raw ?? upn;
  if (!key) return null;
  const concealed = isConcealed(upn, settingOn);
  return {
    id: urlKey(key), url: concealed ? addressOf(raw) : raw, ownerName: concealed ? null : text(r.ownerDisplayName), ownerUpn: concealed ? null : upn,
    deleted: r.isDeleted ?? null, lastActivity: text(r.lastActivityDate), files: whole(r.fileCount), activeFiles: whole(r.activeFileCount),
    used: size(r.storageUsedInBytes), allocated: size(r.storageAllocatedInBytes), ...ownerOf(upn, concealed, directory),
  };
}

const error = (step: string, message: string): CollectError => ({ module: "onedrive", itemId: null, step, message });

export const REPORT_REFUSED = "The OneDrive usage report was not read: it needs the permission Reports.Read.All and a role that may read usage reports (Reports Reader or Global Reader). No OneDrive is shown.";
export const CONCEALED_NOTE = "The report setting conceals user names: owners show Concealed by the report setting and are not matched to accounts. A Global Administrator can turn this off: Settings > Org settings > Reports.";

/** The report setting; null when it cannot be read (each hidden name is then found by its form). */
async function settingOn(c: ReadOnlyClient): Promise<boolean | null> {
  try {
    return await namesConcealed(c);
  } catch (err) {
    if (err instanceof HttpError) return null;
    throw err;
  }
}

/** Run notes: the setting not read, names concealed, owners not read, rows without an address or owner. */
export function oneDriveNotes(setting: boolean | null, directoryError: string | null, drives: OneDrive[], skipped: number): CollectError[] {
  const out: CollectError[] = [];
  if (setting === null) out.push(error("report settings", "The report setting was not read: it needs the permission ReportSettings.Read.All. Owner names that read as a hash are treated as concealed."));
  if (drives.some((d) => d.lookup === "concealed")) out.push(error("usage report", CONCEALED_NOTE));
  if (directoryError) out.push(error("owner accounts", `Owner accounts not read: they need the permission User.Read.All. Microsoft Graph answered ${directoryError}. The column shows Not available.`));
  if (skipped) out.push(error("usage report", `${skipped} rows of the usage report name neither an address nor an owner and are not shown.`));
  return out;
}

async function list(m: ModuleRun): Promise<void> {
  m.onProgress({ phase: PHASE, done: 0, total: 0 });
  let rows: OneDriveRow[];
  try {
    rows = await reportRows(m.client);
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    // Not readable: a run note, and the earlier run's OneDrives stay; never "no OneDrives".
    m.run.addErrors([error("usage report", err.status === 403 ? REPORT_REFUSED : `The OneDrive usage report was not read: ${errorMessage(err)}`)]);
    return;
  }
  const setting = await settingOn(m.client);
  const needDirectory = rows.some((r) => !isConcealed(text(r.ownerPrincipalName), setting === true));
  // A stopped run stores no part of the list: the earlier run's copy stays.
  if (m.signal.aborted) return;
  const { directory, error: directoryError } = needDirectory ? await readDirectory(m.client) : { directory: null, error: null };
  if (m.signal.aborted) return;
  // One item per address: a report that lists an address twice keeps its last row.
  const drives = [...new Map(rows.map((r) => toOneDrive(r, setting === true, directory)).filter((d): d is OneDrive => d !== null).map((d) => [d.id, d])).values()];
  m.run.putItems("onedrive", drives.map(oneDriveBundle), m.now().toISOString());
  m.onProgress({ phase: PHASE, done: drives.length, total: drives.length });
  const errors = oneDriveNotes(setting, directoryError, drives, rows.length - drives.length);
  if (errors.length) m.run.addErrors(errors);
}

/** No checks before a run, and nothing to name: the module reads every OneDrive in layer 1. */
const prepare: Collector["prepare"] = async () => ({ context: {}, tenantDomain: null });

export const onedriveCollector: Collector = { id: "onedrive", graphScopes: GRAPH_SCOPES, selectionKeys: () => [], prepare, list, scan: async () => {} };
