// The tenant the app works for, as the operator enters it in Settings, Tenant (D-027): the tenant
// name (the <name> of <name>.onmicrosoft.com, which also names the SharePoint addresses) and the
// tenant ID. One check for the browser field and the server: neither value may start or end with a
// space; the patterns are anchored and hold no space, so " contoso" and "contoso " are refused, not
// trimmed. An empty value means "not set".
import { z } from "zod";

/** A DNS label: letters, digits and hyphens, no hyphen first or last, at most 63 characters. */
export const TENANT_NAME_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
/** A GUID in the 8-4-4-4-12 form. */
export const TENANT_ID_PATTERN = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;

export const TENANT_NAME_HELP = "Enter the name before .onmicrosoft.com: letters, digits and hyphens, no space before or after.";
export const TENANT_ID_HELP = "Enter the tenant ID in the form 00000000-0000-0000-0000-000000000000, no space before or after.";

export interface Tenant {
  name: string | null;
  id: string | null;
}

/** What is wrong with the typed tenant name, or null when it is valid or empty. */
export function tenantNameError(text: string): string | null {
  return text === "" || TENANT_NAME_PATTERN.test(text) ? null : TENANT_NAME_HELP;
}

/** What is wrong with the typed tenant ID, or null when it is valid or empty. */
export function tenantIdError(text: string): string | null {
  return text === "" || TENANT_ID_PATTERN.test(text) ? null : TENANT_ID_HELP;
}

/** The stored form: the name in lower case, the ID in lower case; empty is null. */
export function normalTenant(t: { name: string | null; id: string | null }): Tenant {
  return { name: t.name ? t.name.toLowerCase() : null, id: t.id ? t.id.toLowerCase() : null };
}

/** The request body of POST /api/tenant: each value valid or null. */
export const tenantSchema = z.object({
  name: z.string().regex(TENANT_NAME_PATTERN).nullable(),
  id: z.string().regex(TENANT_ID_PATTERN).nullable(),
});

/** True when the ID differs: the sign-in, PowerShell and the run list then change tenant. */
export const tenantSwitched = (before: Tenant, after: Tenant): boolean => (before.id ?? null) !== (after.id ?? null);
