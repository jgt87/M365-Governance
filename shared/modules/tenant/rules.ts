// Tenant settings rules: a finding for each setting that differs from the baseline. Pure, no I/O.
// The rule table follows from the baseline table, so a new setting names its level and wording there.
import { rulesVersion, sortByRisk, type Finding, type RiskRule } from "../../findings";
import { BASELINE, baselineOf, SETTING_KEYS, type BaselineSetting, type Reading, type SettingKey } from "./baseline";
import { PS_NOT_READ, type Tenant, type TenantBundle } from "./model";
import type { SettingStatus } from "./words";

export type FindingKind = SettingKey;

export const RULES = Object.fromEntries(
  SETTING_KEYS.map((k) => [k, { level: BASELINE[k].level, title: BASELINE[k].title, why: `${BASELINE[k].why} ${BASELINE[k].change}` }]),
) as Record<FindingKind, RiskRule>;

export const RULES_VERSION = rulesVersion(RULES, { recommended: SETTING_KEYS.map((k) => BASELINE[k].recommended) });

/** One setting as the tenant has it: its value (null: none to show) and how it compares. */
export interface SettingState {
  key: SettingKey;
  value: string | null;
  status: SettingStatus;
}

function statusOf(r: Reading | null): SettingStatus {
  if (r === null || r.ok === null) return "unknown";
  return r.ok ? "meets" : "differs";
}

const compared = (key: SettingKey, r: Reading | null): SettingState => ({ key, value: r?.value ?? null, status: statusOf(r) });

/** A setting only PowerShell gives (D-026): no session, a PowerShell error, or its value. */
function psSettingState(t: Tenant, key: SettingKey, read: NonNullable<BaselineSetting["ps"]>): SettingState {
  const ps = t.ps ?? PS_NOT_READ;
  if (ps.state === "notConnected") return { key, value: null, status: "notConnected" };
  if (ps.state === "notReadable" || !ps.settings) return { key, value: null, status: "unreadable" };
  return compared(key, read(ps.settings, t.settings));
}

/** The state of one setting: not readable, PowerShell not connected, unknown, meets or differs. */
export function settingState(t: Tenant, key: SettingKey): SettingState {
  const b = baselineOf(key);
  if (b.ps) return psSettingState(t, key, b.ps);
  if (!t.readable || !b.read) return { key, value: null, status: "unreadable" };
  return compared(key, b.read(t.settings));
}

export const settingStates = (t: Tenant): SettingState[] => SETTING_KEYS.map((k) => settingState(t, k));

const finding = (t: Tenant, key: SettingKey): Finding => ({
  id: `${key}:${t.id}`, kind: key, level: RULES[key].level, itemId: t.id, target: BASELINE[key].setting, count: 1,
});

/** A finding per setting that differs; none for a setting that is unknown, not readable or waits for PowerShell. */
export function findingsForBundle(b: TenantBundle): Finding[] {
  return sortByRisk(settingStates(b.tenant).filter((s) => s.status === "differs").map((s) => finding(b.tenant, s.key)));
}
