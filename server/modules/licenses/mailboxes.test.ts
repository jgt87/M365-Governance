import { describe, expect, it } from "vitest";
import type { LicenseUser } from "../../../shared/modules/licenses/model";
import { PsError, type PsArg, type PsCommand, type PsReader } from "../../powershell/types";
import { PS_NONE } from "../psNone";
import { markMailbox, sharedMailboxState } from "./mailboxes";

const user = (over: Partial<LicenseUser> = {}): LicenseUser => ({
  id: "u1", name: "Info desk", upn: "Info@demo-tenant.example", enabled: true, guest: false, products: ["Exchange Online (Plan 1)"],
  lastActivity: null, activityKnown: true, lastSignIn: null, signInKnown: true, ...over,
});

function session(answer: unknown, can = true): PsReader & { calls: [PsCommand, Record<string, PsArg> | undefined][] } {
  const calls: [PsCommand, Record<string, PsArg> | undefined][] = [];
  return {
    calls, status: () => ({ state: "connected", connected: [], why: null }), canRead: () => can,
    get: async (command, args) => {
      calls.push([command, args]);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

describe("shared mailboxes (Exchange Online PowerShell, D-026)", () => {
  it("reads the shared mailboxes once and marks a licensed user by object id or sign-in name", async () => {
    const s = session([{ ExternalDirectoryObjectId: "u1", UserPrincipalName: "info@demo-tenant.example" }, { ExternalDirectoryObjectId: null, UserPrincipalName: "Sales@demo-tenant.example" }]);
    const r = await sharedMailboxState(s);
    expect(s.calls).toEqual([["Get-EXOMailbox", { RecipientTypeDetails: "SharedMailbox", ResultSize: "Unlimited" }]]);
    expect(r.errors).toEqual([]);
    expect(markMailbox(user(), r.list, r.state).sharedMailbox).toBe("yes");
    expect(markMailbox(user({ id: "u2", upn: "sales@demo-tenant.example" }), r.list, r.state).sharedMailbox).toBe("yes");
    expect(markMailbox(user({ id: "u3", upn: "ada@demo-tenant.example" }), r.list, r.state).sharedMailbox).toBe("no");
  });

  it("takes one mailbox as an object and none as an empty answer", async () => {
    const one = await sharedMailboxState(session({ ExternalDirectoryObjectId: "u1" }));
    expect(markMailbox(user(), one.list, one.state).sharedMailbox).toBe("yes");
    const none = await sharedMailboxState(session(null));
    expect(markMailbox(user(), none.list, none.state).sharedMailbox).toBe("no");
  });

  it("calls nothing without a session: every user is not connected, with no run note", async () => {
    const s = session([], false);
    const r = await sharedMailboxState(s);
    expect(s.calls).toEqual([]);
    expect(r).toEqual({ list: null, state: "notConnected", errors: [] });
    expect(markMailbox(user(), r.list, r.state).sharedMailbox).toBe("notConnected");
    expect((await sharedMailboxState(PS_NONE)).state).toBe("notConnected");
    expect((await sharedMailboxState(session(new PsError("notConnected", "gone")))).errors).toEqual([]);
  });

  it("makes every user not readable with a run note when the read fails or the output is wrong", async () => {
    for (const answer of [new PsError("failed", "The term is not recognized"), ["not an object"]]) {
      const r = await sharedMailboxState(session(answer));
      expect(r.state).toBe("notReadable");
      expect(r.errors).toMatchObject([{ module: "licenses", step: "shared mailboxes" }]);
      expect(markMailbox(user(), r.list, r.state).sharedMailbox).toBe("notReadable");
    }
  });
});
