// Groups module rows for one group bundle. Pure. A value the tenant did not give says "Not
// available", never zero or empty.
import type { Finding } from "../../findings";
import { makeRow, topLevel, type Row, type SortValue } from "../../rows";
import type { Group, GroupBundle } from "./model";
import { findingsForBundle } from "./rules";
import type { GroupViewKey } from "./views";
import { KIND_WORD, NAME_JOIN, NOT_AVAILABLE, VISIBILITY_WORD } from "./words";

/** A known count, or "Not available". */
const known = (ok: boolean, v: number): SortValue => (ok ? v : NOT_AVAILABLE);

/** Names in one cell: "Not available" when unknown, empty (a dash) when there are none. */
const names = (ok: boolean, list: string[]): SortValue => (ok ? list.join(NAME_JOIN) || null : NOT_AVAILABLE);

function groupRow(g: Group, findings: Finding[]): Row {
  return makeRow("groups", g.id, g.id, topLevel(findings), {
    group: g.name,
    mail: g.mail,
    groupKind: g.team ? KIND_WORD.team : KIND_WORD.group,
    visibility: g.visibility ? VISIBILITY_WORD[g.visibility] : NOT_AVAILABLE,
    ownerCount: known(g.ownersKnown, g.ownerCount),
    ownerNames: names(g.ownersKnown, g.owners),
    memberCount: known(g.membersKnown, g.memberCount),
    guestCount: known(g.membersKnown, g.guestCount),
    guestNames: names(g.membersKnown, g.guests),
    lastActive: g.activityKnown ? g.lastActivity : NOT_AVAILABLE,
    created: g.created,
  });
}

/** The rows of one group in this module's view, and its findings. */
export function rowsForBundle(b: GroupBundle, now: number): { findings: Finding[]; rows: Record<GroupViewKey, Row[]> } {
  const findings = findingsForBundle(b, now);
  return { findings, rows: { groups: [groupRow(b.group, findings)] } };
}
