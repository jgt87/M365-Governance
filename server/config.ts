// Server configuration from environment variables (loaded from .env by `node --env-file-if-exists`).
import path from "node:path";
import { z } from "zod";
import { MODULE_IDS, type ModuleId } from "../shared/model";
import { MAX_PRICE_PER_GB, storagePriceSchema, type StoragePrice } from "../shared/storagePrice";
import { TENANT_NAME_PATTERN } from "../shared/tenant";
import type { RunLimits } from "./modules/collector";

const flag = z.enum(["0", "1"]).default("0").transform((v) => v === "1");

/** An ID that may be left empty (`M365GOV_CLIENT_ID=` in settings.env): empty means not set. */
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const optionalId = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : typeof v === "string" ? v.trim() : v), z.string().uuid().optional());

const envSchema = z.object({
  M365GOV_PORT: z.coerce.number().int().min(1024).max(65535).default(5230),
  M365GOV_DEMO: flag,
  // Without a client ID the tool signs in with Microsoft's public app (D-023).
  M365GOV_CLIENT_ID: optionalId,
  M365GOV_TENANT_ID: optionalId,
  // The tenant name, the <name> of <name>.onmicrosoft.com (Settings, Tenant; D-027).
  M365GOV_TENANT_NAME: z.preprocess((v) => (typeof v === "string" ? blankToUndefined(v.trim()) : v), z.string().regex(TENANT_NAME_PATTERN).optional()),
  M365GOV_DATA_DIR: z.string().min(1).default("data"),
  // Large tenants (D-007): sites scanned in detail per run, shared items per site whose links
  // are read, sites scanned at once.
  M365GOV_SITES_PER_RUN: z.coerce.number().int().min(1).max(1_000_000).default(5000),
  M365GOV_LINK_ITEMS_PER_SITE: z.coerce.number().int().min(1).max(100_000).default(500),
  // Files of a type that cannot take a label, listed per site, newest first; 0 lists none (D-022).
  M365GOV_OTHER_FILES_PER_SITE: z.coerce.number().int().min(0).max(100_000).default(200),
  M365GOV_PARALLEL_SITES: z.coerce.number().int().min(1).max(32).default(8),
  M365GOV_DEMO_SITES: z.coerce.number().int().min(1).max(200_000).default(20),
  // The modules a run reads, comma-separated; sign-in asks only for their scopes.
  M365GOV_MODULES: z
    .string()
    .default("sharepoint")
    .transform((v) => [...new Set(v.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))])
    .pipe(z.array(z.enum(MODULE_IDS)).min(1)),
  // The price per GB of storage per month and its currency (Settings, Storage); empty: no price.
  M365GOV_STORAGE_PRICE: z.preprocess(blankToUndefined, z.coerce.number().min(0).max(MAX_PRICE_PER_GB).optional()),
  M365GOV_STORAGE_CURRENCY: z.preprocess(blankToUndefined, storagePriceSchema.shape.currency.optional()),
});

/** A price with both parts set, else null: no cost is shown. */
function storagePriceOf(perGb: number | undefined, currency: string | undefined): StoragePrice | null {
  return perGb !== undefined && currency !== undefined ? { perGb, currency } : null;
}

export interface Config {
  port: number;
  demo: boolean;
  demoSites: number;
  /** The modules that are on. */
  modules: ModuleId[];
  /** The own app registration; null signs in with Microsoft's public app (D-023). */
  clientId: string | null;
  /** The tenant to sign in to; null takes it from the sign-in. */
  tenantId: string | null;
  /** The tenant name (<name>.onmicrosoft.com); null: the SharePoint address comes from Graph. */
  tenantName: string | null;
  /** The price per GB of storage (Settings, Storage); null: none set, so no cost is shown. */
  storagePrice: StoragePrice | null;
  /** The file the IDs are kept in: settings.env in the home folder when installed, else .env. */
  settingsFile: string;
  dataDir: string;
  distDir: string;
  limits: RunLimits;
}

export class ConfigError extends Error {}

/** settings.env in M365GOV_HOME (set by the start file of an installed tool), else .env in the app folder. */
export function settingsFileFor(env: NodeJS.ProcessEnv, root: string): string {
  const home = env.M365GOV_HOME?.trim();
  return home ? path.join(home, "settings.env") : path.join(root, ".env");
}

export function loadConfig(env: NodeJS.ProcessEnv, root: string): Config {
  const settingsFile = settingsFileFor(env, root);
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const keys = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new ConfigError(`Invalid setting: ${keys}. Check the value in ${settingsFile}; README, Configuration, lists the values.`);
  }
  const e = parsed.data;
  return {
    port: e.M365GOV_PORT,
    demo: e.M365GOV_DEMO,
    demoSites: e.M365GOV_DEMO_SITES,
    modules: e.M365GOV_MODULES,
    limits: {
      sitesPerRun: e.M365GOV_SITES_PER_RUN, linkItemsPerSite: e.M365GOV_LINK_ITEMS_PER_SITE,
      otherFilesPerSite: e.M365GOV_OTHER_FILES_PER_SITE, parallelSites: e.M365GOV_PARALLEL_SITES,
    },
    clientId: e.M365GOV_CLIENT_ID ?? null,
    tenantId: e.M365GOV_TENANT_ID?.toLowerCase() ?? null,
    tenantName: e.M365GOV_TENANT_NAME?.toLowerCase() ?? null,
    storagePrice: storagePriceOf(e.M365GOV_STORAGE_PRICE, e.M365GOV_STORAGE_CURRENCY),
    settingsFile,
    dataDir: path.resolve(root, e.M365GOV_DATA_DIR),
    distDir: path.resolve(root, "dist"),
  };
}
