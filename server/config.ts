// Server configuration from environment variables (loaded from .env by `node --env-file-if-exists`).
import path from "node:path";
import { z } from "zod";
import { MODULE_IDS, type ModuleId } from "../shared/model";
import type { RunLimits } from "./modules/collector";

const flag = z.enum(["0", "1"]).default("0").transform((v) => v === "1");

const envSchema = z.object({
  M365GOV_PORT: z.coerce.number().int().min(1024).max(65535).default(5230),
  M365GOV_DEMO: flag,
  M365GOV_CLIENT_ID: z.string().uuid().optional(),
  M365GOV_TENANT_ID: z.string().uuid().optional(),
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
});

export interface Config {
  port: number;
  demo: boolean;
  demoSites: number;
  /** The modules that are on. */
  modules: ModuleId[];
  clientId: string | null;
  tenantId: string | null;
  dataDir: string;
  distDir: string;
  limits: RunLimits;
}

export class ConfigError extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv, root: string): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const keys = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new ConfigError(`Invalid setting: ${keys}. Copy .env.example to .env and check the values.`);
  }
  const e = parsed.data;
  if (!e.M365GOV_DEMO && (!e.M365GOV_CLIENT_ID || !e.M365GOV_TENANT_ID)) {
    throw new ConfigError("M365GOV_CLIENT_ID and M365GOV_TENANT_ID are required. Copy .env.example to .env, or start with M365GOV_DEMO=1.");
  }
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
    tenantId: e.M365GOV_TENANT_ID ?? null,
    dataDir: path.resolve(root, e.M365GOV_DATA_DIR),
    distDir: path.resolve(root, "dist"),
  };
}
