// Teams policies collector (operator "1a", 2026-12-12): the tenant's Teams settings, one item, read
// with four PowerShell Get- commands when a session is connected (D-012, D-026, psTeams.ts). No
// Graph scope: Graph's teamwork settings with a read scope (GET /teamwork/teamsAppSettings) hold
// only app consent, none of these settings, and the tenant configuration API takes no delegated
// sign-in (checked on Microsoft Learn 2026-12-12). Without a session every setting shows "Not
// readable: PowerShell not connected", never a finding. All in layer 1; layer 2 has nothing left.
import type { CollectError } from "../../../shared/model";
import { TEAMS_ITEM_ID, TEAMS_SOURCES, type TeamsBundle } from "../../../shared/modules/teams/model";
import { TEAMS_ITEM_TITLE } from "../../../shared/modules/teams/words";
import type { PsReader } from "../../powershell/types";
import type { Collector, ModuleRun } from "../collector";
import { readSource } from "./psTeams";

const PHASE = "Reading Teams policies";

/** The item from the four reads, in order (one PowerShell process runs one command at a time), and their run notes. */
export async function readTeams(ps: PsReader): Promise<{ bundle: TeamsBundle; errors: CollectError[] }> {
  const client = await readSource(ps, "client");
  const federation = await readSource(ps, "federation");
  const meeting = await readSource(ps, "meeting");
  const messaging = await readSource(ps, "messaging");
  const errors = [client, federation, meeting, messaging].map((r) => r.error).filter((e): e is CollectError => e !== null);
  const teams = { id: TEAMS_ITEM_ID, title: TEAMS_ITEM_TITLE, client: client.part, federation: federation.part, meeting: meeting.part, messaging: messaging.part };
  return { bundle: { teams }, errors };
}

async function listTeams(m: ModuleRun): Promise<void> {
  m.onProgress({ phase: PHASE, done: 0, total: TEAMS_SOURCES.length });
  const { bundle, errors } = await readTeams(m.ps);
  m.run.putItems("teams", [bundle], m.now().toISOString());
  if (errors.length) m.run.addErrors(errors);
  m.onProgress({ phase: PHASE, done: TEAMS_SOURCES.length, total: TEAMS_SOURCES.length });
}

export const teamsCollector: Collector = {
  id: "teams",
  graphScopes: [],
  selectionKeys: () => [],
  prepare: async () => ({ context: {}, tenantDomain: null }),
  list: listTeams,
  scan: async () => {},
};
