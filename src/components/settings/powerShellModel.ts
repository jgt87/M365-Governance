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

/** The line about the session, with the reason when the server gives one. */
export function stateText(s: PsSessionStatus): string {
  return s.why ? `${STATE_TEXT[s.state]} ${s.why}` : STATE_TEXT[s.state];
}

/** True while the status can change by itself: the tab reads it again every POLL_MS. */
export const isWaiting = (s: PsSessionStatus | null): boolean => s !== null && (s.state === "starting" || s.state === "connecting");

/** The module's connection, or null when it is not connected. */
export const connectionOf = (s: PsSessionStatus | null, module: PsModuleId) => s?.connected.find((c) => c.module === module) ?? null;

/** The text under a module's name: its account, or that it is not connected. */
export function moduleText(s: PsSessionStatus | null, module: PsModuleId): string {
  const c = connectionOf(s, module);
  if (!c) return "Not connected.";
  return c.account ? `Connected as ${c.account}.` : "Connected.";
}

/** Why a module's button cannot act now, or null. `pending`: a Connect or Disconnect has not answered yet. */
export function actionBlocked(demo: boolean, running: boolean, s: PsSessionStatus | null, pending = false): string | null {
  if (demo) return "Demo mode has no PowerShell session.";
  if (running) return "Wait until the run is done.";
  return pending || isWaiting(s) ? "Wait until the sign-in in the PowerShell window is done." : null;
}
