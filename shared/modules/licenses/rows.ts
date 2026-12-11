// Licenses module rows for one product or user bundle, per view. Pure.
import type { Finding } from "../../findings";
import { makeRow, topLevel, type Row } from "../../rows";
import { unusedOf, type LicenseBundle, type LicenseUser, type Product } from "./model";
import { findingsForBundle } from "./rules";
import type { LicViewKey } from "./views";
import { ACCOUNT_WORD, MAILBOX_WORD, NOT_AVAILABLE, NOT_SET, SOURCE_WORD, STATE_WORD, USER_TYPE_WORD } from "./words";

function productRow(p: Product, findings: Finding[]): Row {
  return makeRow("licenses", p.id, p.id, topLevel(findings), {
    name: p.title, code: p.name, status: STATE_WORD[p.status], bought: p.enabled + p.warning + p.suspended, assigned: p.assigned, unused: unusedOf(p), appliesTo: p.appliesTo,
  });
}

function userRow(u: LicenseUser, findings: Finding[]): Row {
  return makeRow("licenses", u.id, u.id, topLevel(findings), {
    name: u.name,
    upn: u.upn,
    account: u.enabled ? ACCOUNT_WORD.on : ACCOUNT_WORD.off,
    type: u.guest ? USER_TYPE_WORD.guest : USER_TYPE_WORD.member,
    products: u.products.join(", ") || null,
    lastActivity: u.activityKnown ? u.lastActivity : NOT_AVAILABLE,
    lastSignIn: u.signInKnown ? u.lastSignIn : NOT_AVAILABLE,
    leaveDate: u.leaveKnown ? (u.leaveDate ?? NOT_SET) : NOT_AVAILABLE,
    source: u.synced === undefined ? null : u.synced ? SOURCE_WORD.ad : SOURCE_WORD.cloud,
    mailbox: mailboxText(u),
  });
}

/** The shared mailbox cell; NOT_AVAILABLE in runs before D-026. */
const mailboxText = (u: LicenseUser): string => (u.sharedMailbox ? MAILBOX_WORD[u.sharedMailbox] : NOT_AVAILABLE);

/** The rows of one product or user in this module's views, and its findings. */
export function rowsForBundle(b: LicenseBundle, now: number): { findings: Finding[]; rows: Record<LicViewKey, Row[]> } {
  const findings = findingsForBundle(b, now);
  return {
    findings,
    rows: b.kind === "product" ? { products: [productRow(b.product, findings)], users: [] } : { products: [], users: [userRow(b.user, findings)] },
  };
}
