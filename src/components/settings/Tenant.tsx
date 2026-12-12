// Settings, Tenant (D-027): the tenant name and tenant ID, saved in the settings file on this computer
// and used wherever the app needs them: the sign-in and Microsoft Teams PowerShell go to the tenant
// ID, SharePoint PowerShell to <name>-admin.sharepoint.com. A value with a space before or after is
// refused (shared/tenant.ts), never trimmed. Saving a different tenant ID signs out on the server;
// the page then loads again, so nothing of the tenant left behind stays on screen.
import { useId, useState } from "react";
import { normalTenant, tenantIdError, tenantNameError } from "../../../shared/tenant";
import { api, errorText as message, type ServerStatus, type TenantState } from "../../lib/api";
import { Section } from "./Section";

type Result = { ok: boolean; text: string } | null;

/** The name of the Settings tab and of its section. */
export const TENANT_TAB = "Tenant";

/** Why Save does nothing, or null when it can save. */
function saveBlocked(status: ServerStatus, name: string, id: string, busy: boolean): string | null {
  if (status.job.status === "running") return "Wait until the run is done.";
  if (busy) return "Saving.";
  if (tenantNameError(name) ?? tenantIdError(id)) return "Correct the value first.";
  const next = normalTenant({ name: name || null, id: id || null });
  return next.name === status.tenant.name && next.id === status.tenant.id ? "Nothing changed." : null;
}

function Field({ id, label, value, error, placeholder, suffix, onChange }: { id: string; label: string; value: string; error: string | null; placeholder: string; suffix?: string; onChange: (v: string) => void }) {
  return (
    <div className="kit-field">
      <label className="kit-label" htmlFor={id}>{label}</label>
      <div className="settings__row">
        <input aria-describedby={`${id}-error`} aria-invalid={error !== null} autoComplete="off" className="kit-input settings-input" id={id} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} spellCheck={false} type="text" value={value} />
        {suffix ? <span className="kit-muted">{suffix}</span> : null}
      </div>
      <p className="kit-error-text settings__hint" id={`${id}-error`}>{error}</p>
    </div>
  );
}

function useSave(onChanged: () => void) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const save = async (t: TenantState) => {
    setBusy(true);
    setResult(null);
    try {
      const r = await api.setTenant(t);
      // A new tenant: load the page again, so no view, panel or filter of the old tenant stays.
      if (r.switched) return window.location.reload();
      setResult({ ok: true, text: "Saved in the settings file on this computer." });
      onChanged();
    } catch (err) {
      setResult({ ok: false, text: message(err) });
    } finally {
      setBusy(false);
    }
  };
  return { busy, result, save };
}

function TenantForm({ status, onChanged }: { status: ServerStatus; onChanged: () => void }) {
  const id = useId();
  const [name, setName] = useState(status.tenant.name ?? "");
  const [tenantId, setTenantId] = useState(status.tenant.id ?? "");
  const s = useSave(onChanged);
  const blocked = saveBlocked(status, name, tenantId, s.busy);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!blocked) void s.save({ name: name || null, id: tenantId || null });
  };
  return (
    <form noValidate onSubmit={submit}>
      <Field error={tenantNameError(name)} id={`${id}-name`} label="Tenant name" onChange={setName} placeholder="contoso" suffix=".onmicrosoft.com" value={name} />
      <Field error={tenantIdError(tenantId)} id={`${id}-id`} label="Tenant ID" onChange={setTenantId} placeholder="00000000-0000-0000-0000-000000000000" value={tenantId} />
      <p className="kit-muted settings__hint">A different tenant ID signs you out and ends the PowerShell sessions. The app then shows only that tenant's results; the results of the other tenant stay on this computer and come back when you switch back.</p>
      <div className="settings__row">
        <button aria-disabled={blocked !== null || undefined} className="kit-btn kit-btn--sm" title={blocked ?? undefined} type="submit">Save</button>
      </div>
      <p aria-live="polite" className={s.result && !s.result.ok ? "kit-notice kit-notice--error" : "kit-muted"}>{s.result?.text ?? ""}</p>
    </form>
  );
}

export function Tenant({ status, onChanged }: { status: ServerStatus | null; onChanged: () => void }) {
  if (!status) return <p className="kit-muted" role="status">Reading the server state.</p>;
  if (status.demo) return <Section title={TENANT_TAB}><p className="settings-section__text">Demo mode shows a fictional tenant: there is no tenant to set.</p></Section>;
  return (
    <Section note="Saved in the settings file on this computer, never in the tenant. The tenant ID sends the sign-in and Microsoft Teams PowerShell to that tenant; the tenant name gives the SharePoint admin address for PowerShell." title={TENANT_TAB}>
      <TenantForm onChanged={onChanged} status={status} />
    </Section>
  );
}
