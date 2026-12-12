// Settings, PowerShell (D-026): the words and choices of the tab, from the session's status. Pure.
import type { PsModuleId, PsSessionStatus } from "../../lib/api";

/** How often the tab reads the status while PowerShell starts or waits for the sign-in. */
export const POLL_MS = 2000;

/** The PowerShell modules, as the operator knows them. */
export const PS_MODULE_TITLE: Record<PsModuleId, string> = { sharepoint: "SharePoint Online", exchange: "Exchange Online", teams: "Microsoft Teams" };

/** What each module reads, for the operator to choose which to connect. */
export const PS_MODULE_READS: Record<PsModuleId, string> = {
  sharepoint: "Tenant settings that Microsoft Graph does not give, and each site's sharing, access and lock settings.",
  exchange: "Which licensed accounts are shared mailboxes.",
  teams: "Teams policies: guest and external access, meeting lobby and recording, and messaging settings. Teams Reader or Global Reader is enough.",
};

const STATE_TEXT: Record<PsSessionStatus["state"], string> = {
  off: "PowerShell is not started. Connect a module to start it.",
  starting: "PowerShell is starting.",
  connecting: "Waiting for the sign-in in the PowerShell window. This can take some minutes.",
  connected: "PowerShell is connected.",
  failed: "PowerShell failed.",
};

/** The line about the session. A reason that belongs to one module shows on that module's row instead. */
export function stateText(s: PsSessionStatus): string {
  const onRow = s.modules.some((m) => m.why === s.why);
  return s.why && !onRow ? `${STATE_TEXT[s.state]} ${s.why}` : STATE_TEXT[s.state];
}

/** True while a sign-in can change the status by itself. */
export const isWaiting = (s: PsSessionStatus | null): boolean => s !== null && (s.state === "starting" || s.state === "connecting");

/** True while the tab reads the status again every POLL_MS: a sign-in waits, or the module check runs. */
export const pollsAgain = (s: PsSessionStatus | null): boolean => isWaiting(s) || s?.checking === true;

/** The module's connection, or null when it is not connected. */
export const connectionOf = (s: PsSessionStatus | null, module: PsModuleId) => s?.connected.find((c) => c.module === module) ?? null;

const moduleOf = (s: PsSessionStatus | null, module: PsModuleId) => s?.modules.find((m) => m.module === module) ?? null;

/** The text before the install command of a module that is not on this machine. */
export const NOT_INSTALLED_TEXT = "Not installed. Install it in Windows PowerShell:";

/** The command that installs the module, when the check found it missing; else null. */
export function installCommandOf(s: PsSessionStatus | null, module: PsModuleId): string | null {
  const m = moduleOf(s, module);
  return m?.installed === false ? m.install : null;
}

/** The text under a module's name: its account, that it is not installed, or not connected with its own reason. */
export function moduleText(s: PsSessionStatus | null, module: PsModuleId): string {
  const c = connectionOf(s, module);
  if (c) return c.account ? `Connected as ${c.account}.` : "Connected.";
  return notConnectedText(s, moduleOf(s, module));
}

function notConnectedText(s: PsSessionStatus | null, m: PsSessionStatus["modules"][number] | null): string {
  if (!m) return "Not connected.";
  if (m.installed === false) return NOT_INSTALLED_TEXT;
  if (m.why) return `Not connected. ${m.why}`;
  return m.installed === null && s?.checking ? "Checking whether the module is installed." : "Not connected.";
}

/** Why one module's button cannot act now: a module that is not installed first, else `blocked`. */
export function moduleBlocked(blocked: string | null, s: PsSessionStatus | null, module: PsModuleId): string | null {
  return installCommandOf(s, module) !== null ? "Install the module first." : blocked;
}

/** Why a module's button cannot act now, or null. `pending`: a Connect or Disconnect has not answered yet. */
export function actionBlocked(demo: boolean, running: boolean, s: PsSessionStatus | null, pending = false): string | null {
  if (demo) return "Demo mode has no PowerShell session.";
  if (running) return "Wait until the run is done.";
  return pending || isWaiting(s) ? "Wait until the sign-in in the PowerShell window is done." : null;
}
