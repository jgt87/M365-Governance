// Settings, Storage: the price per GB of storage per month that the Storage view's cost estimate
// uses. A local setting: the server writes it to the settings file on this computer, never to the
// tenant. No price set: the dashboard shows no cost, never 0.
import { useEffect, useId, useState } from "react";
import { MAX_PRICE_PER_GB, parsePrice, type StoragePrice as Price } from "../../../shared/storagePrice";
import { api, errorText as message } from "../../lib/api";
import { currencyError, priceAfterKey, priceError } from "../../lib/priceField";
import { Section } from "./Section";

type Result = { ok: boolean; text: string } | null;

/** The saved price, and a save that reports what came of it. */
function usePrice() {
  const [saved, setSaved] = useState<Price | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  useEffect(() => {
    api.storagePrice().then(setSaved, (err: unknown) => setResult({ ok: false, text: message(err) }));
  }, []);
  const save = async (price: Price | null) => {
    setBusy(true);
    setResult(null);
    try {
      setSaved(await api.setStoragePrice(price));
      setResult({ ok: true, text: price ? "Saved in the settings file on this computer." : "Price removed: the Storage view shows no cost." });
    } catch (err) {
      setResult({ ok: false, text: message(err) });
    } finally {
      setBusy(false);
    }
  };
  return { saved, busy, result, save };
}

/** The price field: a number input (el-text-field) that takes a comma or point and steps with keys. */
function PriceInput({ id, text, error, onText }: { id: string; text: string; error: string | null; onText: (t: string) => void }) {
  const value = parsePrice(text);
  const onKey = (e: React.KeyboardEvent) => {
    const next = priceAfterKey(e.key, value ?? 0);
    if (next === null) return;
    e.preventDefault();
    onText(String(next));
  };
  return (
    <input aria-describedby={`${id}-error`} aria-invalid={error !== null} aria-valuemax={MAX_PRICE_PER_GB} aria-valuemin={0} aria-valuenow={value ?? undefined} autoComplete="off" className="kit-input storage-price__number" id={id} inputMode="decimal" onBlur={() => value !== null && onText(String(value))} onChange={(e) => onText(e.target.value)} onKeyDown={onKey} placeholder="0.20" role="spinbutton" type="text" value={text} />
  );
}

function PriceForm({ saved, busy, onSave }: { saved: Price | null; busy: boolean; onSave: (p: Price | null) => void }) {
  const id = useId();
  const [priceText, setPriceText] = useState(saved ? String(saved.perGb) : "");
  const [currency, setCurrency] = useState(saved?.currency ?? "");
  const [tried, setTried] = useState(false);
  const errors = { price: tried ? priceError(priceText) : null, currency: tried ? currencyError(currency) : null };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    const perGb = parsePrice(priceText);
    if (perGb === null) return document.getElementById(`${id}-price`)?.focus();
    if (currencyError(currency)) return document.getElementById(`${id}-currency`)?.focus();
    if (!busy) onSave({ perGb, currency: currency.trim() });
  };
  return (
    <form className="storage-price" noValidate onSubmit={submit}>
      <div className="kit-field">
        <label className="kit-label" htmlFor={`${id}-price`}>Price per GB per month</label>
        <PriceInput error={errors.price} id={`${id}-price`} onText={setPriceText} text={priceText} />
        <p className="kit-error-text settings__hint" id={`${id}-price-error`}>{errors.price}</p>
      </div>
      <div className="kit-field">
        <label className="kit-label" htmlFor={`${id}-currency`}>Currency</label>
        <input aria-describedby={`${id}-currency-error`} aria-invalid={errors.currency !== null} autoComplete="off" className="kit-input storage-price__currency" id={`${id}-currency`} maxLength={12} onBlur={() => setCurrency(currency.trim())} onChange={(e) => setCurrency(e.target.value)} placeholder="EUR" type="text" value={currency} />
        <p className="kit-error-text settings__hint" id={`${id}-currency-error`}>{errors.currency}</p>
      </div>
      <div className="settings__row storage-price__actions">
        <button aria-disabled={busy || undefined} className="kit-btn kit-btn--sm kit-btn--primary" type="submit">Save price</button>
        {saved ? <button aria-disabled={busy || undefined} className="kit-btn kit-btn--sm" onClick={() => !busy && onSave(null)} type="button">Remove price</button> : null}
      </div>
    </form>
  );
}

export function StoragePrice() {
  const p = usePrice();
  return (
    <>
      <Section note="The Storage view estimates the cost of the storage each run finds with this price. It is kept on this computer only. Without a price the view shows no cost." title="Storage price">
        {p.saved !== undefined ? <PriceForm busy={p.busy} onSave={(x) => void p.save(x)} saved={p.saved} /> : p.result ? null : <p className="kit-muted" role="status">Reading the price.</p>}
      </Section>
      <p aria-live="polite" className={p.result && !p.result.ok ? "kit-notice kit-notice--error" : "kit-muted"}>{p.result?.text ?? ""}</p>
    </>
  );
}
