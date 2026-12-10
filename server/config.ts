// Server configuration from environment variables (loaded from .env by `node --env-file-if-exists`).
import path from "node:path";
import { z } from "zod";

const flag = z.enum(["0", "1"]).default("0").transform((v) => v === "1");

const envSchema = z.object({
  M365GOV_PORT: z.coerce.number().int().min(1024).max(65535).default(5230),
  M365GOV_DEMO: flag,
  M365GOV_CLIENT_ID: z.string().uuid().optional(),
  M365GOV_TENANT_ID: z.string().uuid().optional(),
  M365GOV_DATA_DIR: z.string().min(1).default("data"),
});

export interface Config {
  port: number;
  demo: boolean;
  clientId: string | null;
  tenantId: string | null;
  dataDir: string;
  distDir: string;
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
    clientId: e.M365GOV_CLIENT_ID ?? null,
    tenantId: e.M365GOV_TENANT_ID ?? null,
    dataDir: path.resolve(root, e.M365GOV_DATA_DIR),
    distDir: path.resolve(root, "dist"),
  };
}
