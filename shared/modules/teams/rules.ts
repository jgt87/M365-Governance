// Teams policies rules: a finding for each setting that differs from the baseline. Pure, no I/O.
// The rule table follows from the baseline table, so a new setting names its level and wording there.
import { rulesVersion, sortByRisk, type Finding, type RiskRule } from "../../findings";
import { BASELINE, SETTING_KEYS, type BaselineSetting, type Reading, type SettingKey } from "./baseline";
import type { Teams, TeamsBundle } from "./model";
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

/** The baseline entry of a key, its reader taking the values of its own source. */
const readerOf = (key: SettingKey) => BASELINE[key] as BaselineSetting & { read: (v: unknown) => Reading | null };

/** The state of one setting: PowerShell not connected (D-026), not readable, unknown, meets or differs. */
export function settingState(t: Teams, key: SettingKey): SettingState {
  const b = readerOf(key);
  const part = t[b.source];
  if (part.state === "notConnected") return { key, value: null, status: "notConnected" };
  if (part.state === "notReadable" || part.values === null) return { key, value: null, status: "unreadable" };
  const r = b.read(part.values);
  return { key, value: r?.value ?? null, status: statusOf(r) };
}

export const settingStates = (t: Teams): SettingState[] => SETTING_KEYS.map((k) => settingState(t, k));

const finding = (t: Teams, key: SettingKey): Finding => ({
  id: `${key}:${t.id}`, kind: key, level: RULES[key].level, itemId: t.id, target: BASELINE[key].setting, count: 1,
});

/** A finding per setting that differs; none for a setting that is unknown, not readable or waits for PowerShell. */
export function findingsForBundle(b: TeamsBundle): Finding[] {
  return sortByRisk(settingStates(b.teams).filter((s) => s.status === "differs").map((s) => finding(b.teams, s.key)));
}
