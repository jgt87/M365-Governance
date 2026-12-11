// Last activity per group from two usage reports (Reports.Read.All): the Microsoft 365 groups
// activity report (mail, SharePoint, Viva Engage) and the Teams team activity report. A group in
// neither report has unknown activity, never "no activity".
import { GRAPH as G, HttpError, type ReadOnlyClient } from "../../graph/client";
import { errorMessage } from "../collector";

export const GROUP_REPORT = `${G}/beta/reports/getOffice365GroupsActivityDetail(period='D180')?$format=application/json`;
export const TEAM_REPORT = `${G}/beta/reports/getTeamsTeamActivityDetail(period='D180')?$format=application/json`;

/** Last activity by group id (lower case); null: in the report with no activity recorded. */
export type ActivityMap = Map<string, string | null>;

/** The id and date fields of one report row, by the report's own key names. */
interface ReportKeys {
  id: string;
  date: string;
}

const KEYS: Record<"group" | "team", ReportKeys> = {
  group: { id: "groupId", date: "lastActivityDate" },
  team: { id: "teamId", date: "lastActivityDate" },
};

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** The newer of two dates, either of which may be missing. */
const newer = (a: string | null | undefined, b: string | null): string | null => (a && b ? (a > b ? a : b) : (a ?? b));

/** Adds one report's rows to `into`, keeping the newest date per group. */
export function addReport(into: ActivityMap, rows: Record<string, unknown>[], keys: ReportKeys): void {
  for (const r of rows) {
    const id = text(r[keys.id])?.toLowerCase();
    if (!id) continue;
    into.set(id, newer(into.get(id), text(r[keys.date])));
  }
}

/**
 * Both reports, merged. A report that fails (403 without Reports.Read.All, or a 5xx after the
 * client's retries) is left out and named in `notes`; with both out, the map is null.
 */
export async function readActivity(c: ReadOnlyClient): Promise<{ activity: ActivityMap | null; notes: string[] }> {
  const activity: ActivityMap = new Map();
  const notes: string[] = [];
  let read = 0;
  for (const [kind, url] of [["group", GROUP_REPORT], ["team", TEAM_REPORT]] as const) {
    try {
      addReport(activity, await c.getAllRestarting<Record<string, unknown>>("graph", url), KEYS[kind]);
      read++;
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      notes.push(`The ${kind === "group" ? "Microsoft 365 groups" : "Teams team"} activity report was not read: ${errorMessage(err)}`);
    }
  }
  return { activity: read ? activity : null, notes };
}
