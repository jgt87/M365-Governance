// Teams policies rows: one row per baseline setting of the one Teams item. Pure.
import type { Finding } from "../../findings";
import { makeRow, type Row } from "../../rows";
import { BASELINE } from "./baseline";
import type { Teams, TeamsBundle } from "./model";
import { findingsForBundle, RULES, settingStates, type SettingState } from "./rules";
import type { TeamsViewKey } from "./views";
import { STATUS_WORD } from "./words";

function settingRow(t: Teams, s: SettingState): Row {
  const b = BASELINE[s.key];
  return makeRow("teams", `${t.id}:${s.key}`, t.id, s.status === "differs" ? RULES[s.key].level : null, {
    setting: b.setting,
    value: s.value,
    recommended: b.recommended,
    status: STATUS_WORD[s.status],
    change: b.change,
  });
}

/** The rows of the item in this module's view, and its findings. The time does not matter here. */
export function rowsForBundle(b: TeamsBundle): { findings: Finding[]; rows: Record<TeamsViewKey, Row[]> } {
  return { findings: findingsForBundle(b), rows: { policies: settingStates(b.teams).map((s) => settingRow(b.teams, s)) } };
}
