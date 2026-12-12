// Settings, PowerShell (D-026): the session's state, each PowerShell module with its account, and
// Connect or Disconnect per module. Connect makes the server run the module's own Connect- command in
// its visible PowerShell window, where the operator signs in with the account they pick; that can
// take minutes, so the button stays busy and the tab reads the status every 2 s while it waits.
// design: a Settings tab, not the run area: connecting is a sign-in, like App registration, done
// once per start; the run area stays for runs.
import { useCallback, useEffect, useState } from "react";
import { api, errorText as message, PS_MODULE_IDS, type PsModuleId, type PsSessionStatus, type ServerStatus } from "../../lib/api";
import { actionBlocked, connectionOf, installCommandOf, moduleBlocked, moduleText, pollsAgain, POLL_MS, PS_MODULE_READS, PS_MODULE_TITLE, stateText } from "./powerShellModel";
import { Section } from "./Section";

/** The session's status, read once and again every POLL_MS while it waits; Connect and Disconnect. */
function usePowerShell(live: boolean) {
  const [status, setStatus] = useState<PsSessionStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PsModuleId | null>(null);
  const read = useCallback(async (ask: () => Promise<PsSessionStatus>) => {
    try {
      setStatus(await ask());
    } catch (err) {
      setError(message(err));
    }
  }, []);
  const load = useCallback(() => read(api.powershellStatus), [read]);
  // Each time the tab opens, the server checks again which modules are installed (an install
  // made meanwhile shows), and the tab reads the status until the check is done.
  useEffect(() => {
    if (live) void read(api.checkPowerShell);
  }, [live, read]);
  const waiting = pollsAgain(status);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [waiting, load]);
  const act = async (module: PsModuleId, connect: boolean) => {
    setPending(module);
    setError(null);
    try {
      await (connect ? api.connectPowerShell(module) : api.disconnectPowerShell(module));
    } catch (err) {
      setError(message(err));
    } finally {
      setPending(null);
      await load();
    }
  };
  return { status, error, pending, act };
}

/** A button that is off with a reason (aria-disabled, still focusable), and busy while its action runs. */
function ModuleButton({ label, blocked, busy, onClick }: { label: string; blocked: string | null; busy: boolean; onClick: () => void }) {
  const off = blocked !== null || busy;
  return (
    <button aria-busy={busy || undefined} aria-disabled={off || undefined} className="kit-btn kit-btn--sm" onClick={() => !off && onClick()} title={busy ? undefined : (blocked ?? undefined)} type="button">
      <span>{label}</span>
    </button>
  );
}

function ModuleRow({ module, status, blocked, busy, onAct }: { module: PsModuleId; status: PsSessionStatus | null; blocked: string | null; busy: boolean; onAct: (connect: boolean) => void }) {
  const connected = connectionOf(status, module) !== null;
  const install = installCommandOf(status, module);
  return (
    <li className="settings-apps__row">
      <div className="settings-apps__text">
        <span className="settings-apps__name">{PS_MODULE_TITLE[module]}</span>
        <span className="kit-muted">{moduleText(status, module)}</span>
        {install && <code className="kit-code">{install}</code>}
        <span className="kit-muted">{PS_MODULE_READS[module]}</span>
      </div>
      <ModuleButton blocked={blocked} busy={busy} label={connected ? "Disconnect" : "Connect"} onClick={() => onAct(!connected)} />
    </li>
  );
}

export function PowerShell({ status: server }: { status: ServerStatus | null }) {
  const live = server !== null && !server.demo;
  const ps = usePowerShell(live);
  if (!server) return <p className="kit-muted" role="status">Reading the server state.</p>;
  if (server.demo) return <Section title="PowerShell"><p className="settings-section__text">Demo mode shows the PowerShell facts as if PowerShell were connected; there is no PowerShell session.</p></Section>;
  const blocked = actionBlocked(false, server.job.status === "running", ps.status, ps.pending !== null);
  return (
    <>
      <Section note="Some settings only PowerShell gives. The tool runs only Get- commands from a fixed list; without a connection those facts show “Not readable: PowerShell not connected”, never a finding." title="PowerShell">
        <p className="settings-section__text" role="status">{ps.status ? stateText(ps.status) : "Reading the PowerShell state."}</p>
        <ul className="settings-apps">
          {PS_MODULE_IDS.map((m) => (
            <ModuleRow blocked={ps.pending === m ? null : moduleBlocked(blocked, ps.status, m)}busy={ps.pending === m} key={m} module={m} onAct={(connect) => void ps.act(m, connect)} status={ps.status} />
          ))}
        </ul>
        <p className="kit-muted settings__hint">Connect opens Microsoft's sign-in in the PowerShell window. Pick the administrator account there; the sign-in can take some minutes.</p>
      </Section>
      <p aria-live="polite" className={ps.error ? "kit-notice kit-notice--error" : "kit-muted"}>{ps.error ?? ""}</p>
    </>
  );
}
