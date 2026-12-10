import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, realpathSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DataNotProtectedError, parseCheck, protectFolder, type Exec } from "./dataProtection";

const dir = () => realpathSync(mkdtempSync(path.join(os.tmpdir(), "m365gov-efs-")));

function fake(check: string, cipherFails = false): { exec: Exec; calls: { file: string; args: string[]; env?: Record<string, string> }[] } {
  const calls: { file: string; args: string[]; env?: Record<string, string> }[] = [];
  const exec: Exec = async (file, args, env) => {
    calls.push({ file, args, env });
    if (file === "cipher.exe" && cipherFails) throw new Error("Access is denied.");
    return file === "cipher.exe" ? "" : check;
  };
  return { exec, calls };
}

describe("run files stay in the encrypted folder", () => {
  it("keeps SQLite temporary data in memory when a run is created or opened", () => {
    const src = readFileSync(path.join(import.meta.dirname, "runDb.ts"), "utf8");
    expect(src).toContain('"PRAGMA temp_store = MEMORY;"');
    expect(src.match(/exec\(TEMP_IN_MEMORY\)/g)).toHaveLength(2);
  });
});

describe("parseCheck", () => {
  it("reads the folder first, then counts files that are not encrypted", () => {
    expect(parseCheck("True\r\nTrue\r\nFalse\r\n")).toEqual({ folder: true, plainFiles: 1 });
    expect(parseCheck("True\n")).toEqual({ folder: true, plainFiles: 0 });
  });

  it("treats empty or strange output as not encrypted", () => {
    expect(parseCheck("")).toEqual({ folder: false, plainFiles: 0 });
    expect(parseCheck("True\nAccess denied\n")).toEqual({ folder: true, plainFiles: 1 });
  });
});

describe("protectFolder", () => {
  it("encrypts with cipher and passes the path as an argument and in the environment only", async () => {
    const d = dir();
    const { exec, calls } = fake("True\nTrue\n");
    await protectFolder(d, exec);
    expect(calls[0]).toEqual({ file: "cipher.exe", args: ["/e", "/s:" + d], env: undefined });
    expect(calls[1]!.env).toEqual({ M365GOV_CHECK_DIR: d });
    expect(calls[1]!.args.join(" ")).not.toContain(d);
  });

  it("stops when the folder or a file is not encrypted, or cipher fails", async () => {
    await expect(protectFolder(dir(), fake("False\n").exec)).rejects.toThrow(DataNotProtectedError);
    await expect(protectFolder(dir(), fake("True\nFalse\n").exec)).rejects.toThrow(/1 files are not/);
    await expect(protectFolder(dir(), fake("True\n", true).exec)).rejects.toThrow(/cannot be encrypted.*Access is denied/);
  });
});
