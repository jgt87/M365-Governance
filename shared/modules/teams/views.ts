// Teams policies module views. Keys are local; the registry addresses them as `teams/<key>`. The
// columns are the tenant settings module's: both are a baseline table.
import type { ViewDef } from "../../viewDefs";
import { TENANT_VIEWS } from "../tenant/views";
import { SETTING_NOUN, TEAMS_TITLE } from "./words";

export const TEAMS_VIEWS = {
  policies: {
    title: TEAMS_TITLE,
    intro:
      "The Teams settings of the tenant against a recommended baseline, one row per setting: guest and external access, meetings and messaging. They are read with PowerShell; without a PowerShell session they show “Not readable: PowerShell not connected”, never a finding.",
    noun: SETTING_NOUN,
    columns: TENANT_VIEWS.settings.columns,
  },
} satisfies Record<string, ViewDef>;

export type TeamsViewKey = keyof typeof TEAMS_VIEWS;
