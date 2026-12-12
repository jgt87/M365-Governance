// The values the server fills into a module's Connect- command. SharePoint needs the tenant's admin
// address, made from the tenant's SharePoint host (Graph's root site, as a run reads it). Exchange
// and Teams take none: their sign-in picks the tenant of the account.
import { adminUrlFor } from "./allowList";
import type { PsArg, PsModule } from "./types";

export function connectArgsFrom(sharePointHost: () => Promise<string>): (module: PsModule) => Promise<Record<string, PsArg>> {
  return async (module) => {
    const args: Record<string, PsArg> = {};
    if (module === "sharepoint") args.Url = adminUrlFor(await sharePointHost());
    return args;
  };
}
