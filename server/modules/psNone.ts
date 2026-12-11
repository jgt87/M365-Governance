// The PowerShell reader a run uses when no session is given (D-026): off, reads nothing, and every
// read rejects as "not connected", so each PowerShell fact shows PS_NOT_CONNECTED, never a finding.
import { PsError, type PsReader, type PsStatus } from "../powershell/types";

const OFF: PsStatus = { state: "off", connected: [], why: null };

export const PS_NONE: PsReader = {
  status: () => OFF,
  canRead: () => false,
  get: async (command) => {
    throw new PsError("notConnected", `${command}: PowerShell is not connected.`);
  },
};
