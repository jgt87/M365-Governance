// Settings, App registration (D-023): which app the sign-in uses, and a way to connect an own app
// registration: pick one from the tenant's list (a read) or enter its client ID. The server writes
// the ID to the settings file on this computer, never to the tenant, and the operator signs in again.
import { useState } from "react";
import { api, type AppRegistration as Registration, type ServerStatus } from "../../lib/api";
import { changeBlocked as changeBlockedOf, clientIdError, findBlocked, modeText, PUBLIC_APP_LIMIT } from "../../lib/appRegistration";
import { Section } from "./Section";

type ListState = { state: "idle" } | { state: "loading" } | { state: "ready"; items: Registration[] } | { state: "error"; message: string };

const message = (err: unknown) => (err instanceof Error ? err.message : "The server did not answer.");

/** A button that is off with a reason: still focusable, its handler does nothing (aria-disabled). */
function ActionButton({ label, blocked, busy, onClick, primary }: { label: string; blocked: string | null; busy?: boolean; onClick: () => void; primary?: boolean }) {
  const off = blocked !== null || busy === true;
  return (
    <button aria-disabled={off || undefined} className={`kit-btn kit-btn--sm${primary ? " kit-btn--primary" : ""}`} onClick={() => !off && onClick()} title={blocked ?? undefined} type="button">
      {label}
    </button>
  );
}

function Current({ status }: { status: ServerStatus }) {
  const app = status.app;
  if (status.demo) return <Section title="Sign-in app"><p className="settings-section__text">Demo mode shows a fictional tenant: there is no sign-in.</p></Section>;
  return (
    <Section title="Sign-in app">
      <p className="settings-section__text">{modeText(app)}</p>
      {app.mode === "public" ? <p className="kit-muted settings-section__text">{PUBLIC_APP_LIMIT}</p> : null}
      <dl className="settings-facts">
        {app.clientId ? (<><dt>Client ID</dt><dd className="settings-facts__id">{app.clientId}</dd></>) : null}
        <dt>Tenant ID</dt>
        {app.tenantId ? <dd className="settings-facts__id">{app.tenantId}</dd> : <dd>Taken from the sign-in</dd>}
      </dl>
    </Section>
  );
}

function Registrations({ list, blocked, busy, onUse }: { list: ListState; blocked: string | null; busy: boolean; onUse: (id: string) => void }) {
  if (list.state === "loading") return <p className="kit-muted" role="status">Reading the app registrations. The sign-in page may ask for the permission to list them.</p>;
  if (list.state === "error") return <p className="kit-notice kit-notice--error" role="alert">{list.message}</p>;
  if (list.state !== "ready") return null;
  if (list.items.length === 0) return <p className="kit-muted">The tenant has no app registrations that this account can see.</p>;
  return (
    <ul className="settings-apps">
      {list.items.map((a) => (
        <li className="settings-apps__row" key={a.clientId}>
          <div className="settings-apps__text">
            <span className="settings-apps__name">{a.name}</span>
            <span className="kit-muted settings-facts__id">{a.clientId}</span>
            {a.fits ? null : <span className="kit-muted">No sign-in address http://localhost for desktop apps; add it before you use this one.</span>}
          </div>
          <ActionButton blocked={blocked ?? (a.fits ? null : "Add the sign-in address http://localhost first.")} busy={busy} label="Use this one" onClick={() => onUse(a.clientId)} />
        </li>
      ))}
    </ul>
  );
}

/** The list of app registrations and the change of app, with their states. */
function useAppChange(onChanged: () => void) {
  const [list, setList] = useState<ListState>({ state: "idle" });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const find = async () => {
    setList({ state: "loading" });
    try {
      setList({ state: "ready", items: (await api.findApps()).items });
    } catch (err) {
      setList({ state: "error", message: message(err) });
    }
  };
  const use = async (clientId: string | null) => {
    setBusy(true);
    setResult(null);
    try {
      const app = await api.setApp(clientId);
      setResult({ ok: true, text: `${modeText(app)} Saved in the settings file on this computer. Sign in again.` });
      onChanged();
      return true;
    } catch (err) {
      setResult({ ok: false, text: message(err) });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { list, find, busy, use, result };
}

function EnterId({ blocked, busy, onUse }: { blocked: string | null; busy: boolean; onUse: (id: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const typed = clientIdError(text);
  const shown = text === "" ? null : typed;
  return (
    <Section note="The application (client) ID is on the Overview page of the app registration in the Microsoft Entra admin center." title="Enter a client ID">
      <div className="settings__row">
        <input aria-describedby="settings-client-id-error" aria-invalid={shown !== null} aria-label="Application (client) ID" autoComplete="off" className="kit-input settings-input" inputMode="text" onChange={(e) => setText(e.target.value)} placeholder="1a2b3c4d-0000-4000-8000-123456789abc" spellCheck={false} type="text" value={text} />
        <ActionButton blocked={blocked ?? typed} busy={busy} label="Use this ID" onClick={() => void onUse(text.trim()).then((ok) => ok && setText(""))} />
      </div>
      <p className="kit-muted settings__hint" id="settings-client-id-error">{shown}</p>
    </Section>
  );
}

export function AppRegistration({ status, onChanged }: { status: ServerStatus | null; onChanged: () => void }) {
  const c = useAppChange(onChanged);
  if (!status) return <p className="kit-muted" role="status">Reading the server state.</p>;
  const changeBlocked = changeBlockedOf(status.demo, status.job.status === "running");
  const failed = c.result !== null && !c.result.ok;
  return (
    <>
      <Current status={status} />
      <Section note="A read of the tenant: it changes nothing there. The list needs the permission Application.Read.All once." title="Find an app registration">
        <ActionButton blocked={findBlocked(status.demo, status.user, status.job.status === "running")} busy={c.list.state === "loading"} label="Find app registrations" onClick={() => void c.find()} primary />
        <Registrations blocked={changeBlocked} busy={c.busy} list={c.list} onUse={(id) => void c.use(id)} />
      </Section>
      <EnterId blocked={changeBlocked} busy={c.busy} onUse={c.use} />
      {status.app.mode === "own" ? (
        <Section note="No setup needed; some SharePoint parts may show as not readable." title="Microsoft's public app">
          <ActionButton blocked={changeBlocked} busy={c.busy} label="Use Microsoft's public app" onClick={() => void c.use(null)} />
        </Section>
      ) : null}
      <p aria-live="polite" className={failed ? "kit-notice kit-notice--error" : "kit-muted"}>{c.result?.text ?? ""}</p>
    </>
  );
}
