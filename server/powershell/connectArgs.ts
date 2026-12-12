// The values the server fills into a module's Connect- command. SharePoint needs the tenant's admin
// address: made from the tenant name of Settings, Tenant (D-027) when it is set, else from the
// tenant's SharePoint host (Graph's root site, as a run reads it). Teams takes the tenant ID when it
// is set, so its sign-in goes to that tenant; Exchange takes none: its sign-in picks the account's tenant.
import type { Tenant } from "../../shared/tenant";
import { adminUrlFor } from "./allowList";
import type { PsArg, PsModule } from "./types";

export function connectArgsFrom(sharePointHost: () => Promise<string>, tenant: () => Tenant = () => ({ name: null, id: null })): (module: PsModule) => Promise<Record<string, PsArg>> {
  return async (module) => {
    const args: Record<string, PsArg> = {};
    const t = tenant();
    if (module === "sharepoint") args.Url = adminUrlFor(t.name ? `${t.name}.sharepoint.com` : await sharePointHost());
    if (module === "teams" && t.id) args.TenantId = t.id;
    return args;
  };
}
