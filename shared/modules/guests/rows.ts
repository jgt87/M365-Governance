// Guests module rows for one guest bundle. Pure.
import type { Finding } from "../../findings";
import { makeRow, topLevel, type Row } from "../../rows";
import { guestDomain, type Guest, type GuestBundle } from "./model";
import { findingsForBundle } from "./rules";
import type { GuestViewKey } from "./views";
import { ACCOUNT_WORD, INVITE_WORD, NAME_JOIN, NO_INVITE, NOT_AVAILABLE } from "./words";

/** Group names in one cell; unknown memberships say "Not available", never empty. */
const groupNames = (g: Guest): string | null => (g.groupsKnown ? g.groups.map((x) => x.name).join(NAME_JOIN) || null : NOT_AVAILABLE);

function guestRow(g: Guest, findings: Finding[]): Row {
  return makeRow("guests", g.id, g.id, topLevel(findings), {
    name: g.name,
    mail: g.mail,
    domain: guestDomain(g),
    account: g.enabled ? ACCOUNT_WORD.on : ACCOUNT_WORD.off,
    invite: g.invite ? INVITE_WORD[g.invite] : NO_INVITE,
    created: g.created,
    lastSignIn: g.signInKnown ? g.lastSignIn : NOT_AVAILABLE,
    groupCount: g.groupsKnown ? g.groups.length : null,
    groupNames: groupNames(g),
  });
}

/** The rows of one guest in this module's view, and its findings. */
export function rowsForBundle(b: GuestBundle, now: number): { findings: Finding[]; rows: Record<GuestViewKey, Row[]> } {
  const findings = findingsForBundle(b, now);
  return { findings, rows: { guests: [guestRow(b.guest, findings)] } };
}
