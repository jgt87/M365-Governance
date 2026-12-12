import { describe, expect, it } from "vitest";
import { findingsForBundle } from "../../../shared/modules/teams/rules";
import { rowsForBundle } from "../../../shared/modules/teams/rows";
import { PS_UNREADABLE_NOTE, STATUS_WORD } from "../../../shared/modules/teams/words";
import { demoPsSession } from "../../powershell/demoSession";
import { PS_NOT_CONNECTED, PsError, type PsCommand, type PsReader } from "../../powershell/types";
import type { ModuleRun } from "../collector";
import { PS_NONE } from "../psNone";
import { readTeams, teamsCollector } from ".";
import { domainScope, senderDomains } from "./psTeams";

/** The Teams reads as the host writes them, with a property the module leaves out. */
const ANSWERS: Partial<Record<PsCommand, unknown>> = {
  "Get-CsTeamsClientConfiguration": [{
    AllowGuestUser: true, AllowEmailIntoChannel: true, RestrictedSenderList: "partner.example; ;supplier.example",
    AllowDropBox: true, AllowBox: false, AllowGoogleDrive: false, AllowShareFile: false, AllowEgnyte: false, ContentPin: "x",
  }],
  "Get-CsTenantFederationConfiguration": [{
    AllowFederatedUsers: true, AllowedDomains: "AllowAllKnownDomains", BlockedDomains: ["Domain=blocked.example"],
    AllowTeamsConsumer: false, AllowTeamsConsumerInbound: true, ExternalAccessWithTrialTenants: "Blocked",
  }],
  "Get-CsTeamsMeetingPolicy": [{
    AllowAnonymousUsersToJoinMeeting: false, AllowAnonymousUsersToStartMeeting: false, AutoAdmittedUsers: "Everyone",
    AllowPSTNUsersToBypassLobby: false, AllowExternalParticipantGiveRequestControl: false, AllowCloudRecording: true, NewMeetingRecordingExpirationDays: -1,
  }],
  "Get-CsTeamsMessagingPolicy": { AllowSecurityEndUserReporting: true },
};

/** A session that answers from `answers`; an Error answer rejects. */
const session = (answers: Partial<Record<PsCommand, unknown>>, can = true): PsReader & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls, status: () => ({ state: "connected", connected: [], why: null }), canRead: () => can,
    get: async (command, args) => {
      calls.push(command);
      if (args !== undefined) throw new Error("the Teams reads pass no arguments");
      const a = answers[command];
      if (a instanceof Error) throw a;
      return a;
    },
  };
};

describe("Teams policies collector", () => {
  it("asks for no Graph scope and reads the four commands once each, in order", async () => {
    expect(teamsCollector.graphScopes).toEqual([]);
    const s = session(ANSWERS);
    const { bundle, errors } = await readTeams(s);
    expect(s.calls).toEqual(["Get-CsTeamsClientConfiguration", "Get-CsTenantFederationConfiguration", "Get-CsTeamsMeetingPolicy", "Get-CsTeamsMessagingPolicy"]);
    expect(errors).toEqual([]);
    expect(bundle.teams.client).toEqual({ state: "read", values: { guestAccess: true, emailIntoChannel: true, emailSenderDomains: 2, cloudStorage: ["AllowDropBox"] } });
    expect(bundle.teams.federation.values).toMatchObject({ federation: true, allowedDomains: "all", blockedDomains: 1, consumer: false, trialTenants: "Blocked" });
    expect(bundle.teams.meeting.values).toMatchObject({ lobbyBypass: "Everyone", recordingExpiryDays: -1 });
    expect(findingsForBundle(bundle).map((f) => f.kind).sort()).toEqual(["cloudStorage", "externalAccess", "guestAccess", "lobbyBypass", "recordingExpiry"]);
  });

  it("keeps a value it does not know as null (Not available), never as a safe value", async () => {
    const odd = {
      ...ANSWERS,
      "Get-CsTeamsMeetingPolicy": [{ AutoAdmittedUsers: "SomethingNew", AllowAnonymousUsersToJoinMeeting: "yes", NewMeetingRecordingExpirationDays: "x" }],
      "Get-CsTenantFederationConfiguration": [{ AllowFederatedUsers: true, AllowedDomains: {}, BlockedDomains: "x", ExternalAccessWithTrialTenants: 1 }],
      "Get-CsTeamsClientConfiguration": [{ AllowDropBox: true }],
    };
    const { bundle } = await readTeams(session(odd));
    expect(bundle.teams.meeting.values).toMatchObject({ lobbyBypass: null, anonymousJoin: null, recordingExpiryDays: null });
    expect(bundle.teams.federation.values).toMatchObject({ allowedDomains: null, blockedDomains: null, trialTenants: null });
    expect(bundle.teams.client.values).toMatchObject({ cloudStorage: null, guestAccess: null });
    const statuses = rowsForBundle(bundle).rows.policies.filter((r) => /:(lobbyBypass|externalAccess|cloudStorage)$/.test(r.key)).map((r) => r.cells.status);
    expect(statuses).toEqual([STATUS_WORD.unknown, STATUS_WORD.unknown, STATUS_WORD.unknown]);
  });

  it("reads the text forms of AllowedDomains and RestrictedSenderList", () => {
    expect(domainScope("AllowAllKnownDomains")).toBe("all");
    expect(domainScope("Microsoft.Rtc.Management.WritableConfig.Settings.Edge.AllowAllKnownDomains")).toBe("all");
    expect(domainScope("Domain=partner.example")).toBe("listed");
    expect(domainScope({ AllowedDomain: [{ Domain: "partner.example" }] })).toBe("listed");
    expect(domainScope([])).toBe("listed");
    for (const v of [null, undefined, "", 3, {}]) expect(domainScope(v)).toBeNull();
    expect(senderDomains("")).toBe(0);
    expect(senderDomains(null)).toBeNull();
  });

  it("does not call PowerShell without a session, and gives no run note", async () => {
    const s = session(ANSWERS, false);
    const { bundle, errors } = await readTeams(s);
    expect(s.calls).toEqual([]);
    expect(errors).toEqual([]);
    const rows = rowsForBundle(bundle).rows.policies;
    expect(new Set(rows.map((r) => r.cells.status))).toEqual(new Set([PS_NOT_CONNECTED]));
    expect(findingsForBundle(bundle)).toEqual([]);
    const gone = await readTeams(session({ ...ANSWERS, "Get-CsTeamsMeetingPolicy": new PsError("notConnected", "gone") }));
    expect(gone.bundle.teams.meeting.state).toBe("notConnected");
    expect(gone.errors).toEqual([]);
  });

  it("stores a failed command as not readable with a run note, and keeps the other commands", async () => {
    for (const answer of [new PsError("failed", "Access denied"), "not an object"]) {
      const { bundle, errors } = await readTeams(session({ ...ANSWERS, "Get-CsTenantFederationConfiguration": answer }));
      expect(bundle.teams.federation).toEqual({ state: "notReadable", values: null });
      expect(bundle.teams.client.state).toBe("read");
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatchObject({ module: "teams", step: "Get-CsTenantFederationConfiguration" });
      expect(errors[0]!.message.startsWith(PS_UNREADABLE_NOTE)).toBe(true);
    }
  });

  it("puts one item in the run in layer 1, with the PowerShell facts not connected when no session is given", async () => {
    const put: unknown[][] = [];
    const errors: unknown[] = [];
    const m = {
      onProgress: () => {}, now: () => new Date("2026-12-01T09:00:00Z"), ps: PS_NONE,
      run: { putItems: (_m: string, b: unknown[]) => put.push(b), addErrors: (e: unknown[]) => errors.push(...e) },
    } as unknown as ModuleRun;
    await teamsCollector.list(m);
    expect(put).toEqual([[expect.objectContaining({ teams: expect.objectContaining({ client: { state: "notConnected", values: null } }) })]]);
    expect(errors).toEqual([]);
  });

  it("reads the demo session's answers into a bundle the rules judge", async () => {
    const { bundle, errors } = await readTeams(demoPsSession());
    expect(errors).toEqual([]);
    expect(Object.values(bundle.teams).filter((p) => typeof p === "object").every((p) => (p as { state: string }).state === "read")).toBe(true);
    expect(findingsForBundle(bundle).length).toBeGreaterThan(0);
  });
});
