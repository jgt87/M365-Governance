// The operator's own name and tenant name never appear in tracked files or commit messages
// (operator, 2026-12-11). The terms live only on this computer, in the gitignored file
// private-terms.sha256: one SHA-256 (hex) of a lower-case word per line, so the file itself holds
// no name. Every word of every tracked text file and of the last commit messages is hashed and
// looked up. Without the file (CI, another computer) the test is skipped.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const TERMS_FILE = path.join(ROOT, "private-terms.sha256");
const COMMITS = 200;
const BINARY = /\.(png|jpe?g|gif|ico|webp|woff2?|zip|sqlite|db)$/i;

const hash = (word: string) => createHash("sha256").update(word).digest("hex");
const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const git = (args: string[]) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

/** "file: line N" for each place where a word hashes to a private term. */
function hits(name: string, text: string, terms: Set<string>): string[] {
  return text.split("\n").flatMap((line, i) => (words(line).some((w) => terms.has(hash(w))) ? [`${name}: line ${i + 1}`] : []));
}

/** The hashed terms; read inside the tests: a skipped describe still runs its body. */
const readTerms = () => new Set(readFileSync(TERMS_FILE, "utf8").split(/\r?\n/).map((l) => l.trim().toLowerCase()).filter((l) => /^[0-9a-f]{64}$/.test(l)));

describe.skipIf(!existsSync(TERMS_FILE))("private terms", () => {
  it("reads at least one term", () => {
    expect(readTerms().size).toBeGreaterThan(0);
  });

  it("finds no private term in a tracked file", () => {
    const terms = readTerms();
    const files = git(["ls-files", "-z"]).split("\0").filter((f) => f && !BINARY.test(f) && existsSync(path.join(ROOT, f)));
    const found = files.flatMap((f) => hits(f, readFileSync(path.join(ROOT, f), "utf8"), terms));
    expect(found).toEqual([]);
  });

  it("finds no private term in the last commit messages", () => {
    const terms = readTerms();
    const log = git(["log", `-${COMMITS}`, "--format=%h %B%x00"]);
    const found = log.split("\0").flatMap((m) => hits(`commit ${m.trim().slice(0, 7)}`, m, terms));
    expect(found).toEqual([]);
  });
});
