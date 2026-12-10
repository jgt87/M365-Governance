// Entry point: `node --env-file-if-exists=.env --import tsx server/index.ts` from the source, or
// `node server.mjs` in an installed package (scripts/package.mjs bundles this file).
// Binds 127.0.0.1 only. Logs go to stderr with a [m365gov] prefix; tokens are never logged.
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHandler } from "./app";
import { ConfigError, loadConfig } from "./config";
import { BIND_HOST } from "./http/guard";
import { StaticIndex } from "./http/static";
import { createDeps } from "./runtime";
import { DataNotProtectedError } from "./store/dataProtection";

/** Vite dev server port; its /api proxy sends requests with this Origin. */
export const DEV_PORT = 5231;

/** The app folder: the one holding package.json. The bundle sits in it; this file sits in server/. */
export function appRoot(here: string): string {
  return existsSync(path.join(here, "package.json")) ? here : path.resolve(here, "..");
}

async function main(): Promise<void> {
  const root = appRoot(path.dirname(fileURLToPath(import.meta.url)));
  const demoFlag = process.argv.includes("--demo") ? { M365GOV_DEMO: "1" } : {};
  const cfg = loadConfig({ ...process.env, ...demoFlag }, root);
  const files = new StaticIndex(cfg.distDir);
  const count = await files.size();
  const version = (JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { version: string }).version;
  const deps = await createDeps(cfg, [cfg.port, DEV_PORT], files, { userAgent: `NONISV|M365Governance|M365Governance/${version}` });
  const server = createServer(createHandler(deps));
  server.listen(cfg.port, BIND_HOST, () => {
    process.stderr.write(`[m365gov] listening on http://${BIND_HOST}:${cfg.port}${cfg.demo ? " (demo mode)" : ""}; ${count} static files\n`);
  });
}

main().catch((err: unknown) => {
  process.stderr.write(`[m365gov] ${err instanceof ConfigError || err instanceof DataNotProtectedError ? err.message : err instanceof Error ? err.stack : String(err)}\n`);
  process.exit(1);
});
