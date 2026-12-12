import { describe, expect, it } from "vitest";
import { teams } from ".";
import { BASELINE, SETTING_KEYS } from "./baseline";
import { demoTeamsPolicies } from "./demo";
import { TEAMS_ITEM_ID, TEAMS_SOURCES, type Teams, type TeamsValues } from "./model";
import { rowsForBundle } from "./rows";
import { findingsForBundle, RULES, settingState } from "./rules";
import { TEAMS_VIEWS } from "./views";
import { STATUS_WORD } from "./words";

/** Values that meet the baseline in every setting. */
const GOOD: TeamsValues = {
  client: { guestAccess: false, emailIntoChannel: false, emailSenderDomains: 0, cloudStorage: [] },
  federation: { federation: true, allowedDomains: "listed", blockedDomains: 0, consumer: false, consumerInbound: false, trialTenants: "Blocked" },
  meeting: { anonymousJoin: false, anonymousStart: false, lobbyBypass: "EveryoneInCompanyExcludingGuests", dialInBypass: false, externalControl: false, cloudRecording: true, recordingExpiryDays: 120 },
  messaging: { securityReporting: true },
};

type Over = { [S in keyof TeamsValues]?: Partial<TeamsValues[S]> };

const item = (over: Over = {}): Teams => ({
  id: TEAMS_ITEM_ID, title: "Microsoft Teams",
  client: { state: "read", values: { ...GOOD.client, ...over.client } },
  federation: { state: "read", values: { ...GOOD.federation, ...over.federation } },
  meeting: { state: "read", values: { ...GOOD.meeting, ...over.meeting } },
  messaging: { state: "read", values: { ...GOOD.messaging, ...over.messaging } },
});
const kinds = (over: Over) => findingsForBundle({ teams: item(over) }).map((f) => f.kind).sort();
const cell = (t: Teams, key: string) => rowsForBundle({ teams: t }).rows.policies.find((r) => r.key.endsWith(`:${key}`))!.cells;

describe("Teams policies baseline", () => {
  it("gives no finding when every setting meets the baseline", () => {
    expect(kinds({})).toEqual([]);
  });

  it("flags each setting that differs, with the table's level", () => {
    expect(findingsForBundle({ teams: item({ federation: { allowedDomains: "all", blockedDomains: 2 } }) })).toMatchObject([{ kind: "externalAccess", level: "medium", target: BASELINE.externalAccess.setting }]);
    expect(kinds({ client: { guestAccess: true, emailIntoChannel: true, cloudStorage: ["AllowDropBox"] } })).toEqual(["cloudStorage", "emailIntoChannel", "guestAccess"]);
    expect(kinds({ federation: { consumer: true, trialTenants: "Allowed" } })).toEqual(["consumer", "trialTenants"]);
    expect(kinds({ meeting: { anonymousJoin: true, anonymousStart: true, lobbyBypass: "Everyone", dialInBypass: true, externalControl: true, recordingExpiryDays: -1 } }))
      .toEqual(["anonymousJoin", "anonymousStart", "dialInBypass", "externalControl", "lobbyBypass", "recordingExpiry"]);
    expect(kinds({ messaging: { securityReporting: false } })).toEqual(["securityReporting"]);
    expect(RULES.lobbyBypass.level).toBe("medium");
  });

  it("judges settings that depend on another one", () => {
    // Email from listed sender domains only, recording off, external access off.
    expect(kinds({ client: { emailIntoChannel: true, emailSenderDomains: 2 }, meeting: { cloudRecording: false, recordingExpiryDays: -1 } })).toEqual([]);
    expect(kinds({ federation: { federation: false, allowedDomains: "all", trialTenants: "Allowed" } })).toEqual([]);
    expect(cell(item({ federation: { allowedDomains: "all", blockedDomains: 1 } }), "externalAccess").value).toBe("All external domains (1 blocked domain)");
    expect(cell(item({ federation: { consumer: true, consumerInbound: false } }), "consumer").value).toBe("On, only people in the organization start chats");
    expect(cell(item({ client: { cloudStorage: ["AllowDropBox", "AllowBox"] } }), "cloudStorage").value).toBe("Dropbox, Box");
    expect(cell(item(), "lobbyBypass").value).toBe("People in my org");
    expect(cell(item(), "recordingExpiry").value).toBe("After 120 days");
  });

  it("shows a missing value as Not available, never as meeting the baseline", () => {
    expect(settingState(item({ meeting: { lobbyBypass: null } }), "lobbyBypass")).toEqual({ key: "lobbyBypass", value: null, status: "unknown" });
    expect(settingState(item({ federation: { allowedDomains: null } }), "externalAccess").status).toBe("unknown");
    expect(settingState(item({ client: { emailIntoChannel: true, emailSenderDomains: null } }), "emailIntoChannel")).toEqual({ key: "emailIntoChannel", value: "On", status: "unknown" });
    expect(kinds({ meeting: { lobbyBypass: null, recordingExpiryDays: null }, client: { cloudStorage: null } })).toEqual([]);
  });

  it("shows every setting as not connected without a session (D-026), with no finding", () => {
    const off: Teams = { ...item(), client: { state: "notConnected", values: null }, federation: { state: "notConnected", values: null }, meeting: { state: "notConnected", values: null }, messaging: { state: "notConnected", values: null } };
    for (const k of SETTING_KEYS) expect(settingState(off, k)).toEqual({ key: k, value: null, status: "notConnected" });
    expect(STATUS_WORD.notConnected).toBe("Not readable: PowerShell not connected");
    expect(findingsForBundle({ teams: off })).toEqual([]);
    expect(teams.item({ teams: off }).readability).toBe("full");
  });

  it("shows the settings of a failed command as Not readable, and keeps the others", () => {
    const t: Teams = { ...item({ client: { guestAccess: true } }), meeting: { state: "notReadable", values: null } };
    const meeting = SETTING_KEYS.filter((k) => BASELINE[k].source === "meeting");
    for (const k of meeting) expect(settingState(t, k).status).toBe("unreadable");
    expect(findingsForBundle({ teams: t }).map((f) => f.kind)).toEqual(["guestAccess"]);
    expect(teams.item({ teams: t }).readability).toBe("partial");
    const none = Object.fromEntries(TEAMS_SOURCES.map((s) => [s, { state: "notReadable", values: null }]));
    expect(teams.item({ teams: { ...t, ...none } as Teams }).readability).toBe("none");
  });

  it("gives one row per setting with value, recommended, status and the change", () => {
    const rows = rowsForBundle({ teams: item({ messaging: { securityReporting: false } }) }).rows.policies;
    expect(rows.map((r) => r.key)).toEqual(SETTING_KEYS.map((k) => `${TEAMS_ITEM_ID}:${k}`));
    const report = rows.find((r) => r.key.endsWith(":securityReporting"))!;
    expect(report.module).toBe("teams");
    expect(report.level).toBe(RULES.securityReporting.level);
    expect(report.cells).toMatchObject({ value: "Off", recommended: "On", status: STATUS_WORD.differs, change: BASELINE.securityReporting.change });
  });

  it("gives every demo row a cell for each column but the scan time, and stays the same per seed", () => {
    const demo = demoTeamsPolicies();
    expect(JSON.stringify(demoTeamsPolicies())).toBe(JSON.stringify(demo));
    expect(demo).toHaveLength(1);
    const { rows, findings } = rowsForBundle(demo[0]!);
    for (const r of rows.policies) for (const c of TEAMS_VIEWS.policies.columns.filter((c) => c.key !== "scanned")) expect(r.cells, c.key).toHaveProperty(c.key);
    expect(new Set(rows.policies.map((r) => r.cells.status))).toEqual(new Set([STATUS_WORD.meets, STATUS_WORD.differs, STATUS_WORD.unknown]));
    expect(findings.length).toBeGreaterThan(0);
    expect(teams.bundleSchema.parse(demo[0])).toEqual(demo[0]);
    expect(JSON.stringify(demo)).not.toMatch(/@|\.(com|net|org)\b/);
  });
});
