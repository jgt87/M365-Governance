// Tenant settings rows: one row per baseline setting of the one tenant item. Pure.
import type { Finding } from "../../findings";
import { makeRow, type Row } from "../../rows";
import { BASELINE } from "./baseline";
import type { Tenant, TenantBundle } from "./model";
import { findingsForBundle, RULES, settingStates, type SettingState } from "./rules";
import type { TenantViewKey } from "./views";
import { STATUS_WORD } from "./words";

function settingRow(t: Tenant, s: SettingState): Row {
  const b = BASELINE[s.key];
  return makeRow("tenant", `${t.id}:${s.key}`, t.id, s.status === "differs" ? RULES[s.key].level : null, {
    setting: b.setting,
    value: s.value,
    recommended: b.recommended,
    status: STATUS_WORD[s.status],
    change: b.change,
  });
}

/** The rows of the tenant in this module's view, and its findings. The time does not matter here. */
export function rowsForBundle(b: TenantBundle): { findings: Finding[]; rows: Record<TenantViewKey, Row[]> } {
  return { findings: findingsForBundle(b), rows: { settings: settingStates(b.tenant).map((s) => settingRow(b.tenant, s)) } };
}
