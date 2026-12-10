// Static files: an allow-list built from the files in dist/ at start, never a directory mount.
// A request path is looked up as a key; it is never joined to a file system path.
import { promises as fs } from "node:fs";
import path from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
};

export interface StaticFile {
  file: string;
  type: string;
}

async function walk(dir: string, base: string, out: Map<string, StaticFile>): Promise<void> {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, base, out);
      continue;
    }
    const type = TYPES[path.extname(entry.name).toLowerCase()];
    if (!type) continue;
    out.set("/" + path.relative(base, full).split(path.sep).join("/"), { file: full, type });
  }
}

/**
 * The allow-list, built again when dist/index.html changes (a new build), so a running server
 * never serves file names from an older build.
 */
export class StaticIndex {
  private files = new Map<string, StaticFile>();
  private stamp = -1;

  constructor(private readonly distDir: string) {}

  async get(urlPath: string): Promise<StaticFile | undefined> {
    const mtime = await fs.stat(path.join(this.distDir, "index.html")).then((s) => s.mtimeMs, () => 0);
    if (mtime !== this.stamp) {
      this.files = await buildStaticIndex(this.distDir);
      this.stamp = mtime;
    }
    return this.files.get(urlPath);
  }

  async size(): Promise<number> {
    await this.get("/");
    return this.files.size;
  }
}

/** Map of URL path to file. Empty when dist/ is missing (the API still works). */
export async function buildStaticIndex(distDir: string): Promise<Map<string, StaticFile>> {
  const out = new Map<string, StaticFile>();
  const exists = await fs.stat(distDir).then((s) => s.isDirectory(), () => false);
  if (!exists) return out;
  await walk(distDir, distDir, out);
  const index = out.get("/index.html");
  if (index) out.set("/", index);
  return out;
}
