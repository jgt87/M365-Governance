// Writes settings to the settings file (settings.env, or .env from the source), so the next start
// uses them too: the app registration IDs (D-023), the modules that are on and the storage price
// per GB. A local file only:
// nothing is written to the tenant. The other lines stay as they are; the file before the change is
// kept as <file>.bak.
import { promises as fs } from "node:fs";
import type { ModuleId } from "../shared/model";
import { storagePriceSchema, type StoragePrice } from "../shared/storagePrice";
import { normalTenant, tenantSchema, type Tenant } from "../shared/tenant";
import type { AppIds } from "./auth/signin";

const KEYS = { clientId: "M365GOV_CLIENT_ID", tenantId: "M365GOV_TENANT_ID" } as const;
const MODULES_KEY = "M365GOV_MODULES";
const TENANT_NAME_KEY = "M365GOV_TENANT_NAME";
const PRICE_KEYS = { perGb: "M365GOV_STORAGE_PRICE", currency: "M365GOV_STORAGE_CURRENCY" } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The settings text with each `KEY=value` line set: in place of the key's line, else of the
 * installer's commented example (`# KEY=...`), else added at the end. Keeps the line ending.
 */
export function withSettings(text: string, values: Record<string, string>): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text === "" ? [] : text.replace(/\r?\n$/, "").split(/\r?\n/);
  for (const [key, value] of Object.entries(values)) {
    if (/[\r\n]/.test(value)) throw new Error("A setting holds a line break.");
    const line = `${key}=${value}`;
    const set = lines.findIndex((l) => new RegExp(`^\\s*${key}\\s*=`).test(l));
    const at = set >= 0 ? set : lines.findIndex((l) => new RegExp(`^\\s*#\\s*${key}\\s*=`).test(l));
    if (at >= 0) lines[at] = line;
    else lines.push(line);
  }
  return lines.join(eol) + eol;
}

/** The settings text with both ID lines set; an empty value means "not set". */
export function withIds(text: string, ids: AppIds): string {
  for (const v of [ids.clientId, ids.tenantId]) if (v !== null && !UUID.test(v)) throw new Error("An ID is not in the form 00000000-0000-0000-0000-000000000000.");
  return withSettings(text, { [KEYS.clientId]: ids.clientId ?? "", [KEYS.tenantId]: ids.tenantId ?? "" });
}

/** The settings text with the storage price lines set; null empties both (no price). */
export function withStoragePrice(text: string, price: StoragePrice | null): string {
  const p = price === null ? null : storagePriceSchema.parse(price);
  return withSettings(text, { [PRICE_KEYS.perGb]: p ? String(p.perGb) : "", [PRICE_KEYS.currency]: p?.currency ?? "" });
}

/** The settings text with the tenant name and ID lines set (D-027); a value with a space before or
 *  after, or in another form, is refused here too. An empty value means "not set". */
export function withTenant(text: string, tenant: Tenant): string {
  const t = normalTenant(tenantSchema.parse(tenant));
  return withSettings(text, { [TENANT_NAME_KEY]: t.name ?? "", [KEYS.tenantId]: t.id ?? "" });
}

/** The settings text with the modules line set. */
export const withModules = (text: string, modules: readonly ModuleId[]): string => withSettings(text, { [MODULES_KEY]: modules.join(",") });

/** Changes the file with `change`; keeps the old file as <file>.bak. */
async function rewrite(file: string, change: (text: string) => string): Promise<void> {
  let old = "";
  try {
    old = await fs.readFile(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  const next = change(old);
  if (old) await fs.writeFile(`${file}.bak`, old, "utf8");
  await fs.writeFile(file, next, "utf8");
}

/** Sets both IDs in the file. */
export const writeIds = (file: string, ids: AppIds): Promise<void> => rewrite(file, (t) => withIds(t, ids));

/** Sets the tenant name and ID in the file. */
export const writeTenant = (file: string, tenant: Tenant): Promise<void> => rewrite(file, (t) => withTenant(t, tenant));

/** Sets the modules that are on in the file. */
export const writeModules = (file: string, modules: readonly ModuleId[]): Promise<void> => rewrite(file, (t) => withModules(t, modules));

/** Sets the storage price in the file; null: no price. */
export const writeStoragePrice = (file: string, price: StoragePrice | null): Promise<void> => rewrite(file, (t) => withStoragePrice(t, price));
