// Fictional Teams settings for demo mode and tests. Its own seeded generator: the other modules'
// draws do not change. Deterministic per seed. Some settings differ from the baseline, one has no
// value ("Not available"), and every command reads as if a PowerShell session were connected.
import { rng } from "../../demoData";
import { PS_SEED } from "../tenant/demo";
import { PS_READ_STATES } from "../tenant/model";
import { TEAMS_ITEM_ID, type TeamsBundle, type TeamsValues } from "./model";
import { AUTO_ADMIT, STORAGE_KEYS, TRIAL_ACCESS } from "./names";
import { TEAMS_ITEM_TITLE } from "./words";

const pick = <T>(list: readonly T[], r: () => number): T => list[Math.floor(r() * list.length)]!;
const coin = (r: () => number, p = 0.5) => r() < p;

function demoValues(r: () => number): TeamsValues {
  return {
    client: { guestAccess: true, emailIntoChannel: coin(r), emailSenderDomains: 0, cloudStorage: STORAGE_KEYS.filter(() => coin(r, 0.3)) },
    federation: {
      federation: true,
      allowedDomains: coin(r, 0.7) ? "all" : "listed",
      blockedDomains: Math.floor(r() * 4),
      consumer: coin(r),
      consumerInbound: coin(r),
      trialTenants: pick(TRIAL_ACCESS, r),
    },
    meeting: {
      anonymousJoin: coin(r, 0.7),
      anonymousStart: false,
      lobbyBypass: pick(AUTO_ADMIT.slice(0, 4), r),
      dialInBypass: coin(r, 0.3),
      externalControl: false,
      cloudRecording: true,
      // No value this version knows: the setting shows "Not available".
      recordingExpiryDays: null,
    },
    messaging: { securityReporting: coin(r) },
  };
}

/** The demo tenant's Teams settings: one item. The seed offset keeps it apart from the tenant module's draws. */
export function demoTeamsPolicies(seed = 41): TeamsBundle[] {
  const v = demoValues(rng(seed + PS_SEED));
  const read = <T>(values: T) => ({ state: PS_READ_STATES[0], values });
  return [{
    teams: {
      id: TEAMS_ITEM_ID, title: TEAMS_ITEM_TITLE,
      client: read(v.client), federation: read(v.federation), meeting: read(v.meeting), messaging: read(v.messaging),
    },
  }];
}
