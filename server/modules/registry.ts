// The server's module registry, total over ModuleId: a module that has no collector does not
// compile. Sign-in scopes follow from the modules that are on (modules item 3).
import type { ModuleId } from "../../shared/model";
import type { Collector } from "./collector";
import { groupsCollector } from "./groups";
import { guestsCollector } from "./guests";
import { licensesCollector } from "./licenses";
import { onedriveCollector } from "./onedrive";
import { sharepointCollector } from "./sharepoint";
import { teamsCollector } from "./teams";
import { tenantCollector } from "./tenant";

export const COLLECTORS: Record<ModuleId, Collector> = { sharepoint: sharepointCollector, licenses: licensesCollector, guests: guestsCollector, groups: groupsCollector, onedrive: onedriveCollector, teams: teamsCollector, tenant: tenantCollector };

/** The sign-in scope when the modules that are on read no Graph at all (Teams policies reads with
 *  PowerShell only): the account's own profile, so the sign-in still asks for one read scope. */
export const SIGN_IN_SCOPE = "https://graph.microsoft.com/User.Read";

/** The Graph scopes of these modules, each once, in a fixed order; never empty. */
export function scopesFor(modules: readonly ModuleId[]): string[] {
  const scopes = [...new Set(modules.flatMap((m) => COLLECTORS[m].graphScopes))].sort();
  return scopes.length ? scopes : [SIGN_IN_SCOPE];
}
