// Snapshot store: one JSON file per run in <dataDir>/snapshots. Files are written once
// (temp file, re-read, rename) and never overwritten, so an earlier run stays as it was.
import { promises as fs } from "node:fs";
import path from "node:path";
import { snapshotSchema, summarize, type Snapshot, type SnapshotSummary } from "../../shared/model";

const ID_RE = /^[0-9TZ-]{15,32}$/;

export function snapshotId(date: Date): string {
  return date.toISOString().replace(/[:.]/g, "").replace(/\d{3}Z$/, "Z");
}

export class SnapshotStore {
  constructor(private readonly dir: string) {}

  private fileFor(id: string): string {
    if (!ID_RE.test(id)) throw new Error("Invalid snapshot id.");
    const file = path.resolve(this.dir, `${id}.json`);
    if (path.dirname(file) !== path.resolve(this.dir)) throw new Error("Invalid snapshot id.");
    return file;
  }

  async save(snap: Snapshot): Promise<void> {
    const valid = snapshotSchema.parse(snap);
    const file = this.fileFor(valid.id);
    await fs.mkdir(this.dir, { recursive: true });
    const exists = await fs.stat(file).then(() => true, () => false);
    if (exists) throw new Error(`Snapshot ${valid.id} exists already.`);
    const tmp = `${file}.tmp`;
    const text = JSON.stringify(valid);
    await fs.writeFile(tmp, text, "utf8");
    if ((await fs.readFile(tmp, "utf8")) !== text) throw new Error("Snapshot write check failed.");
    await fs.rename(tmp, file);
  }

  async read(id: string): Promise<Snapshot> {
    const text = await fs.readFile(this.fileFor(id), "utf8");
    return snapshotSchema.parse(JSON.parse(text));
  }

  /** Newest first. A file that fails to parse is listed by the error, never rewritten. */
  async list(): Promise<{ items: SnapshotSummary[]; unreadable: string[] }> {
    const names = await fs.readdir(this.dir).catch(() => [] as string[]);
    const items: SnapshotSummary[] = [];
    const unreadable: string[] = [];
    for (const name of names.filter((n) => n.endsWith(".json")).sort().reverse()) {
      const id = name.slice(0, -5);
      try {
        items.push(summarize(await this.read(id)));
      } catch {
        unreadable.push(name);
      }
    }
    return { items, unreadable };
  }
}
