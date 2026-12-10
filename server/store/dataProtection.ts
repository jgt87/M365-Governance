// Run files hold real people and links, so the data folder is encrypted for the Windows user
// with EFS (D-010): SQLite reads and writes the files as usual, and a copied disk, profile or
// file moved off the machine cannot be read. EFS keys are protected with DPAPI.
// cipher.exe is a signed Windows tool; the check reads attributes only, which works in
// PowerShell's Constrained Language mode. Paths travel in arguments and an environment
// variable, never inside a command string. The tool stores no tenant data in a folder it could
// not encrypt: it stops with the reason instead.
import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";

export type Exec = (file: string, args: string[], env?: Record<string, string>) => Promise<string>;

const TIMEOUT_MS = 10 * 60 * 1000;

export const execTool: Exec = (file, args, env) =>
  new Promise((resolve, reject) => {
    const child = execFile(file, args, { windowsHide: true, timeout: TIMEOUT_MS, env: { ...process.env, ...env } }, (err, stdout) => (err ? reject(err) : resolve(String(stdout))));
    child.on("error", reject);
  });

/** One line per item, the folder first: True when it carries the Encrypted attribute. */
const CHECK =
  '$p = $env:M365GOV_CHECK_DIR; @(@(Get-Item -LiteralPath $p) + @(Get-ChildItem -LiteralPath $p -File -Recurse) | ForEach-Object { "$($_.Attributes)" -match "Encrypted" })';

export interface CheckResult {
  folder: boolean;
  plainFiles: number;
}

/** Reads the check's output. Anything but True/False lines counts as not encrypted. */
export function parseCheck(out: string): CheckResult {
  const lines = out.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const ok = (l: string | undefined) => l === "True";
  return { folder: ok(lines[0]), plainFiles: lines.slice(1).filter((l) => !ok(l)).length };
}

export class DataNotProtectedError extends Error {}

const HINT = "Windows Home has no EFS, and IT can turn it off. Ask IT whether EFS is allowed on this machine (D-010).";

/** Encrypts the folder and every file in it, then proves it. Throws when that fails. */
export async function protectFolder(dir: string, exec: Exec = execTool): Promise<void> {
  await mkdir(dir, { recursive: true });
  try {
    await exec("cipher.exe", ["/e", "/s:" + dir]);
  } catch (err) {
    throw new DataNotProtectedError(`The data folder cannot be encrypted (${err instanceof Error ? err.message.split("\n")[0] : "cipher failed"}). ${HINT}`);
  }
  const r = parseCheck(await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", CHECK], { M365GOV_CHECK_DIR: dir }));
  if (!r.folder || r.plainFiles > 0) {
    throw new DataNotProtectedError(`The data folder is not fully encrypted (${r.folder ? `${r.plainFiles} files are not` : "the folder is not"}). ${HINT}`);
  }
}
