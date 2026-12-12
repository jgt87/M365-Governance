// The owners' accounts (User.Read.All): one paged list of every user with four fields, matched to
// the report by sign-in name. One list call serves every OneDrive; never one call per OneDrive.
// A sign-in name the report setting hides (a hash) is never matched.
import { z } from "zod";
import type { Lookup, OneDrive } from "../../../shared/modules/onedrive/model";
import { USER_TYPE_WORD } from "../../../shared/modules/onedrive/words";
import { GRAPH as G, HttpError, type ReadOnlyClient } from "../../graph/client";

export const USERS_URL = `${G}/v1.0/users?$select=id,userPrincipalName,accountEnabled,userType&$top=999`;

const userSchema = z.object({ id: z.string(), userPrincipalName: z.string().nullish(), accountEnabled: z.boolean().nullish(), userType: z.string().nullish() });

export interface Account {
  enabled: boolean | null;
  guest: boolean | null;
}

/** Accounts by sign-in name in lower case. */
export type Directory = Map<string, Account>;

/** Every user's account, or null with the reason when Graph refuses or fails (owners unknown, not "not found"). */
export async function readDirectory(c: ReadOnlyClient): Promise<{ directory: Directory | null; error: string | null }> {
  try {
    const users = (await c.getAll<unknown>("graph", USERS_URL)).map((r) => userSchema.parse(r));
    const directory: Directory = new Map();
    for (const u of users) {
      if (!u.userPrincipalName) continue;
      directory.set(u.userPrincipalName.toLowerCase(), { enabled: u.accountEnabled ?? null, guest: u.userType ? u.userType === USER_TYPE_WORD.guest : null });
    }
    return { directory, error: null };
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    return { directory: null, error: err.message };
  }
}

/** A sign-in name the report hides: the report setting is on, or the name is a hash (no "@"). */
export const isConcealed = (upn: string | null, settingOn: boolean): boolean => settingOn || (upn !== null && !upn.includes("@"));

/** The owner facts of one OneDrive from the directory. */
export function ownerOf(upn: string | null, concealed: boolean, directory: Directory | null): Pick<OneDrive, "lookup" | "enabled" | "guest"> {
  const none = (lookup: Lookup) => ({ lookup, enabled: null, guest: null });
  if (concealed) return none("concealed");
  if (!directory || upn === null) return none("notRead");
  const account = directory.get(upn.toLowerCase());
  return account ? { lookup: "matched", ...account } : none("notFound");
}
