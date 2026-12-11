// Settings, Modules: a switch per module. A run reads only the modules that are on, and the side
// menu shows only their views. The server writes the change to the settings file on this computer
// (in demo mode it keeps it in memory); a module turned on asks for a new sign-in for its permissions.
import { useState } from "react";
import { MODULE_IDS, type ModuleId } from "../../../shared/model";
import { MODULES } from "../../../shared/registry";
import { api, errorText as message, type ServerStatus } from "../../lib/api";
import { flipped, isLast, savedText, switchBlocked } from "../../lib/modulesSetting";
import { MODULE_UI } from "../../modules/registry";
import { Switch } from "../../styles/kit/react/Switch";
import { Section } from "./Section";


/** One switch. The last module that is on keeps its colours and says why it stays on when flipped
 *  (isLast); a run in progress or a change being saved fades every switch (aria-disabled). */
function ModuleSwitch({ id, on, blocked, last, busy, onFlip, onRefused }: { id: ModuleId; on: boolean; blocked: string | null; last: boolean; busy: boolean; onFlip: () => void; onRefused: (why: string) => void }) {
  // The kit Switch (button role="switch" in a clickable row): a blocked switch is disabled; the last
  // one that is on stays enabled, so a press says why it stays on (onRefused) instead of doing nothing.
  const change = () => {
    if (blocked !== null) onRefused(blocked);
    else onFlip();
  };
  return (
    <li className="settings-modules__row">
      <Switch busy={busy} checked={on} disabled={blocked !== null && !last} label={MODULES[id].title} onChange={change} />
      <p className="kit-muted settings-modules__about">{blocked && !last ? blocked : MODULE_UI[id].about}</p>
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
