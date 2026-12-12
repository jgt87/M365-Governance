// The check that a PowerShell module keeps no token file after its sign-in (D-009, D-026): a module
// that writes one is left out. The documentation does not settle which files each module writes
// (Exchange Online 3.7 and later signs in through the Windows broker, and writes a temporary module
// and a telemetry log to %TMP%), so every check below is null, "needs a live probe", until a probe
// on a tenant fills it in.
import type { PsModule } from "./types";

/** Resolves with the path of a token file the module left on disk, or null when there is none. */
export type TokenFileCheck = () => Promise<string | null>;

export const TOKEN_FILE_CHECK: Record<PsModule, TokenFileCheck | null> = {
  sharepoint: null,
  exchange: null,
  // MicrosoftTeams 7.9.0 and later signs in through the Windows broker (WAM); Microsoft Learn does
  // not say whether the module keeps a token cache file (checked 2026-12-12).
  teams: null,
};
