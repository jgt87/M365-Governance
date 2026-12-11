// Tenant settings module views. Keys are local; the registry addresses them as `tenant/<key>`.
import { col, RISK_COLUMN, SCANNED_KEY, type ColumnDef, type ViewDef } from "../../viewDefs";
import { GUEST_VIEWS } from "../guests/views";
import { SETTING_NOUN, TENANT_TITLE } from "./words";

/** The read time column, as the other tenant-wide modules label it. */
const READ_AT: ColumnDef = GUEST_VIEWS.guests.columns.find((c) => c.key === SCANNED_KEY)!;

export const TENANT_VIEWS = {
  settings: {
    title: TENANT_TITLE,
    intro:
      "The SharePoint and OneDrive settings of the tenant against a recommended baseline, one row per setting. Settings Microsoft Graph does not give are read with PowerShell; without a PowerShell session they show “Not readable: PowerShell not connected”, never a finding.",
    noun: SETTING_NOUN,
    columns: [
      RISK_COLUMN, col("setting", "Setting", "text", true), col("value", "Value"), col("recommended", "Recommended"),
      col("status", "Status"), col("change", "What to change"), READ_AT,
    ],
  },
} satisfies Record<string, ViewDef>;

export type TenantViewKey = keyof typeof TENANT_VIEWS;
