// The OneDrive usage report (Reports.Read.All; beta, for the JSON form): one row per OneDrive. Read
// as one CSV file first and as JSON pages if that fails, as the SharePoint site report is: the paged
// form can fail for good with "503: The continuation cannot be processed currently" (operator,
// 2026-12-11). Fields and CSV headers checked on Microsoft Learn 2026-12-12
// (reportroot-getonedriveusageaccountdetail, beta and v1.0; v1.0 gives CSV only).
import { z } from "zod";
import { GRAPH as G, HttpError, type ReadOnlyClient } from "../../graph/client";
import { csvRecords } from "../../graph/csv";

export const ONEDRIVE_REPORT = `${G}/beta/reports/getOneDriveUsageAccountDetail(period='D180')`;
export const REPORT_CSV = `${ONEDRIVE_REPORT}?$format=text/csv`;
export const REPORT_JSON = `${ONEDRIVE_REPORT}?$format=application/json`;

const reportRowSchema = z.object({
  siteUrl: z.string().nullish(),
  ownerDisplayName: z.string().nullish(),
  ownerPrincipalName: z.string().nullish(),
  isDeleted: z.boolean().nullish(),
  lastActivityDate: z.string().nullish(),
  fileCount: z.number().nullish(),
  activeFileCount: z.number().nullish(),
  storageUsedInBytes: z.number().nullish(),
  storageAllocatedInBytes: z.number().nullish(),
});
export type OneDriveRow = z.infer<typeof reportRowSchema>;

/** The CSV header of each text field the module uses. */
const CSV_TEXT = {
  siteUrl: "Site URL", ownerDisplayName: "Owner Display Name", ownerPrincipalName: "Owner Principal Name", lastActivityDate: "Last Activity Date",
} as const satisfies Partial<Record<keyof OneDriveRow, string>>;
const CSV_NUMBER = {
  fileCount: "File Count", activeFileCount: "Active File Count", storageUsedInBytes: "Storage Used (Byte)", storageAllocatedInBytes: "Storage Allocated (Byte)",
} as const satisfies Partial<Record<keyof OneDriveRow, string>>;
const CSV_DELETED = "Is Deleted";

/** "true" or "false" as a boolean; anything else (an empty cell) is unknown. */
function flag(v: string | null): boolean | null {
  const s = v?.toLowerCase();
  return s === "true" ? true : s === "false" ? false : null;
}

/** One CSV record as a report row; an empty cell is null, never zero. */
export function rowFromCsv(rec: Record<string, string>): OneDriveRow {
  const text = (h: string) => rec[h]?.trim() || null;
  const num = (h: string) => { const v = text(h); return v === null || !Number.isFinite(Number(v)) ? null : Number(v); };
  const row: Record<string, unknown> = { isDeleted: flag(text(CSV_DELETED)) };
  for (const [k, h] of Object.entries(CSV_TEXT)) row[k] = text(h);
  for (const [k, h] of Object.entries(CSV_NUMBER)) row[k] = num(h);
  return reportRowSchema.parse(row);
}

/**
 * Every row of the report. A refusal (403: no Reports.Read.All or no reports role) is thrown at
 * once: the JSON form would be refused the same way.
 */
export async function reportRows(c: ReadOnlyClient): Promise<OneDriveRow[]> {
  try {
    const rows = csvRecords(await c.getReportFile(REPORT_CSV)).map(rowFromCsv);
    c.log(`OneDrive usage report read as one file: ${rows.length} rows`);
    return rows;
  } catch (err) {
    if (err instanceof HttpError && err.status === 403) throw err;
    c.log(`the OneDrive usage report as one file failed (${err instanceof Error ? err.message : String(err)}); reading it page by page`);
  }
  const raw = await c.getAllRestarting<unknown>("graph", REPORT_JSON);
  return raw.map((r) => reportRowSchema.parse(r));
}
