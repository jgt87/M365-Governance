// Shared mailboxes from Exchange Online PowerShell (D-026): Get-EXOMailbox -RecipientTypeDetails
// SharedMailbox -ResultSize Unlimited, one call, parsed with a schema. A licensed user is a shared
// mailbox when its Entra ID object id (ExternalDirectoryObjectId) or sign-in name matches. Graph's
// mailboxSettings/userPurpose may say "shared" too, but reading other users' mailbox settings with a
// delegated sign-in is not verified, so the PowerShell read stays (orchestrator, 2026-12-11).
import { z } from "zod";
import type { CollectError } from "../../../shared/model";
import { licenseUserSchema, type LicenseUser, type MailboxState } from "../../../shared/modules/licenses/model";
import { PsError, type PsReader } from "../../powershell/types";
import { errorMessage } from "../collector";

const mailboxSchema = z.object({
  ExternalDirectoryObjectId: licenseUserSchema.shape.id.nullish().catch(null),
  UserPrincipalName: licenseUserSchema.shape.upn.nullish().catch(null),
});

/** The parameters: shared mailboxes only, all of them (the allow-list takes these values only). */
const SHARED_ONLY: { RecipientTypeDetails: "SharedMailbox"; ResultSize: "Unlimited" } = { RecipientTypeDetails: "SharedMailbox", ResultSize: "Unlimited" };

/** ConvertTo-Json writes one result as an object and none as nothing: take each as a list. */
const listOf = (body: unknown): unknown[] => (Array.isArray(body) ? body : body === null || body === undefined || body === "" ? [] : [body]);

/** The ids and sign-in names (lower case) of the shared mailboxes. */
export interface SharedMailboxes {
  ids: Set<string>;
  upns: Set<string>;
}

export async function readSharedMailboxes(ps: PsReader): Promise<SharedMailboxes> {
  const rows = listOf(await ps.get("Get-EXOMailbox", SHARED_ONLY)).map((r) => mailboxSchema.parse(r));
  return {
    ids: new Set(rows.map((r) => r.ExternalDirectoryObjectId).filter((v): v is string => !!v)),
    upns: new Set(rows.map((r) => r.UserPrincipalName?.toLowerCase()).filter((v): v is string => !!v)),
  };
}

export interface MailboxRead {
  list: SharedMailboxes | null;
  state: MailboxState;
  /** The run note of a failed read; none for "not connected" (a status, D-026). */
  errors: CollectError[];
}

const NOT_CONNECTED: MailboxRead = { list: null, state: "notConnected", errors: [] };

/** The list, "not connected", or "not readable" with a run note. */
export async function sharedMailboxState(ps: PsReader): Promise<MailboxRead> {
  if (!ps.canRead("Get-EXOMailbox")) return NOT_CONNECTED;
  try {
    return { list: await readSharedMailboxes(ps), state: "no", errors: [] };
  } catch (err) {
    if (err instanceof PsError && err.kind === "notConnected") return NOT_CONNECTED;
    const message = `Shared mailboxes not readable with Exchange Online PowerShell; the column shows Not readable: ${errorMessage(err)}`;
    return { list: null, state: "notReadable", errors: [{ module: "licenses", itemId: null, step: "shared mailboxes", message }] };
  }
}

/** The user marked against the list; without a list every user gets the state of the read. */
export function markMailbox(u: LicenseUser, list: SharedMailboxes | null, state: MailboxState): LicenseUser {
  if (!list) return { ...u, sharedMailbox: state };
  const shared = list.ids.has(u.id) || list.upns.has(u.upn.toLowerCase());
  return { ...u, sharedMailbox: shared ? "yes" : "no" };
}
