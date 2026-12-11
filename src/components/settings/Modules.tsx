// Settings, Modules: a switch per module. A run reads only the modules that are on, and the side
// menu shows only their views. The server writes the change to the settings file on this computer
// (in demo mode it keeps it in memory); a module turned on asks for a new sign-in for its permissions.
import { useState } from "react";
import { MODULE_IDS, type ModuleId } from "../../../shared/model";
import { MODULES } from "../../../shared/registry";
import { api, type ServerStatus } from "../../lib/api";
import { flipped, isLast, savedText, switchBlocked } from "../../lib/modulesSetting";
import { MODULE_UI } from "../../modules/registry";
import { Section } from "./Section";

const message = (err: unknown) => (err instanceof Error ? err.message : "The server did not answer.");

/** One switch. The last module that is on keeps its colours and says why it stays on when flipped
 *  (isLast); a run in progress or a change being saved fades every switch (aria-disabled). */
function ModuleSwitch({ id, on, blocked, last, busy, onFlip, onRefused }: { id: ModuleId; on: boolean; blocked: string | null; last: boolean; busy: boolean; onFlip: () => void; onRefused: (why: string) => void }) {
  const faded = (blocked !== null && !last) || busy;
  const hint = `module-${id}-about`;
  const change = () => {
    if (busy) return;
    if (blocked !== null) onRefused(blocked);
    else onFlip();
  };
  return (
    <li className="settings-modules__row">
      <label className="kit-switch" title={blocked ?? undefined}>
        <input aria-describedby={hint} aria-disabled={faded || undefined} checked={on} onChange={change} role="switch" type="checkbox" />
        <span aria-hidden="true" className="kit-switch__track" />
        {MODULES[id].title}
      </label>
      <p className="kit-muted settings-modules__about" id={hint}>{MODULE_UI[id].about}</p>
    </li>
  );
}

export function Modules({ status, onChanged }: { status: ServerStatus | null; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  if (!status) return <p className="kit-muted" role="status">Reading the server state.</p>;
  const running = status.job.status === "running";
  const flip = async (id: ModuleId) => {
    const turnedOn = !status.modules.includes(id);
    setBusy(true);
    setResult(null);
    try {
      await api.setModules(flipped(id, status.modules));
      setResult({ ok: true, text: savedText(turnedOn, status.demo) });
      onChanged();
    } catch (err) {
      setResult({ ok: false, text: message(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Section note="A run reads only the modules that are on, and the side menu shows only their views. A module asks for its read permissions at the next sign-in." title="Modules">
        <ul className="settings-modules">
          {MODULE_IDS.map((id) => (
            <ModuleSwitch blocked={switchBlocked(id, status.modules, running)} busy={busy} id={id} key={id} last={!running && isLast(id, status.modules)} on={status.modules.includes(id)} onFlip={() => void flip(id)} onRefused={(why) => setResult({ ok: false, text: why })} />
          ))}
        </ul>
      </Section>
      <p aria-live="polite" className={result && !result.ok ? "kit-notice kit-notice--error" : "kit-muted"}>{result?.text ?? ""}</p>
    </>
  );
}
