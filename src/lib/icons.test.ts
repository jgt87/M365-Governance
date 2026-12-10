import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error: plain .mjs script without types
import { iconNamesFrom } from "../../scripts/build-icons.mjs";
import { ICON_NAMES } from "./icons";

const SRC = path.resolve(__dirname, "..");

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? files(full, ext) : ext.test(e.name) ? [full] : [];
  });
}

describe("icons", () => {
  it("every literal icon name in a component is in ICON_NAMES", () => {
    const known = new Set<string>(ICON_NAMES);
    const used = files(SRC, /\.tsx$/).flatMap((f) => [...readFileSync(f, "utf8").matchAll(/<Icon[^>]*\bname="([a-z0-9-]+)"/g)].map((m) => `${path.basename(f)}: ${m[1]}`));
    expect(used.filter((u) => !known.has(u.split(": ")[1]!))).toEqual([]);
  });

  it("the generated icon file holds exactly ICON_NAMES (run npm run icons)", () => {
    const generated = readFileSync(path.join(SRC, "styles", "kit", "kit-icons.js"), "utf8");
    const data = JSON.parse(/const data = (\{[\s\S]*?\});\n/.exec(generated)![1]!) as Record<string, string>;
    expect(Object.keys(data).sort()).toEqual([...ICON_NAMES].sort());
    expect(iconNamesFrom(readFileSync(path.join(SRC, "lib", "icons.ts"), "utf8"))).toEqual([...ICON_NAMES].sort());
  });
});
