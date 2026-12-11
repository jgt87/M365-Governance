import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OLD_CACHE_FILES, removeOldCache, SIGN_IN_PROMPT } from "./signin";

describe("token storage (D-009)", () => {
  it("removes token cache files an earlier version left on disk", async () => {
    const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), "m365gov-auth-")));
    for (const f of OLD_CACHE_FILES) writeFileSync(path.join(dir, f), "x");
    writeFileSync(path.join(dir, "keep.txt"), "x");
    expect(await removeOldCache(dir)).toEqual(OLD_CACHE_FILES);
    for (const f of OLD_CACHE_FILES) expect(existsSync(path.join(dir, f))).toBe(false);
    expect(existsSync(path.join(dir, "keep.txt"))).toBe(true);
    expect(await removeOldCache(dir)).toEqual([]);
  });

  it("asks which account at every sign-in, so the operator can pick the administrator account", () => {
    const src = readFileSync(path.join(import.meta.dirname, "signin.ts"), "utf8");
    expect(SIGN_IN_PROMPT).toBe("select_account");
    expect(src.match(/acquireTokenInteractive\(\{\s*scopes: this\.graphScopes,[\s\S]*?prompt: SIGN_IN_PROMPT/)).not.toBeNull();
  });

  it("gives MSAL no cache plugin, so tokens never reach the disk", () => {
    const src = readFileSync(path.join(import.meta.dirname, "signin.ts"), "utf8").replace(/\/\/.*$/gm, "");
    expect(src).not.toMatch(/cachePlugin|msal-node-extensions|PersistenceCreator|writeFile/);
  });
});
