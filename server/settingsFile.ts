// Writes the app registration IDs to the settings file (settings.env, or .env from the source), so
// the next start uses them too (D-023). A local file only: nothing is written to the tenant. The
// other lines stay as they are; the file before the change is kept as <file>.bak.
import { promises as fs } from "node:fs";
import type { AppIds } from "./auth/signin";

const KEYS = { clientId: "M365GOV_CLIENT_ID", tenantId: "M365GOV_TENANT_ID" } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The settings text with both ID lines set; an empty value means "not set". Keeps the line ending. */
export function withIds(text: string, ids: AppIds): string {
  for (const v of [ids.clientId, ids.tenantId]) if (v !== null && !UUID.test(v)) throw new Error("An ID is not in the form 00000000-0000-0000-0000-000000000000.");
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text === "" ? [] : text.replace(/\r?\n$/, "").split(/\r?\n/);
  for (const [field, key] of Object.entries(KEYS) as [keyof AppIds, string][]) {
    const line = `${key}=${ids[field] ?? ""}`;
    const at = lines.findIndex((l) => new RegExp(`^\\s*${key}\\s*=`).test(l));
    if (at >= 0) lines[at] = line;
    else lines.push(line);
  }
  return lines.join(eol) + eol;
}

/** Sets both IDs in the file; keeps the old file as <file>.bak. */
export async function writeIds(file: string, ids: AppIds): Promise<void> {
  let old = "";
  try {
    old = await fs.readFile(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  const next = withIds(old, ids);
  if (old) await fs.writeFile(`${file}.bak`, old, "utf8");
  await fs.writeFile(file, next, "utf8");
}
