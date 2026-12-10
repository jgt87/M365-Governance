// The runs on disk: one SQLite file per run in <dataDir>/runs. A file is never overwritten; a run
// that stopped is continued in its own file. Open files are kept open (one handle per run).
import { mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import type { RunSummary } from "../../shared/model";
import { RunDb, type RunMeta } from "./runDb";

const ID_RE = /^[0-9TZ-]{15,32}$/;

export function runId(date: Date): string {
  return date.toISOString().replace(/[:.]/g, "").replace(/\d{3}Z$/, "Z");
}

/** Where runs come from: files on disk, or one run in memory (demo, tests). */
export interface RunSource {
  list(): { items: RunSummary[]; unreadable: string[] };
  get(id: string): RunDb;
}

export class UnknownRunError extends Error {}

export class RunStore implements RunSource {
  private readonly open = new Map<string, RunDb>();

  constructor(private readonly dir: string) {}

  private fileFor(id: string): string {
    if (!ID_RE.test(id)) throw new UnknownRunError("No such run.");
    const file = path.resolve(this.dir, `${id}.sqlite`);
    if (path.dirname(file) !== path.resolve(this.dir)) throw new UnknownRunError("No such run.");
    return file;
  }

  private ids(): string[] {
    let names: string[] = [];
    try {
      names = readdirSync(this.dir);
    } catch {
      return [];
    }
    return names.filter((n) => n.endsWith(".sqlite")).map((n) => n.slice(0, -7)).filter((id) => ID_RE.test(id)).sort().reverse();
  }

  create(meta: RunMeta): RunDb {
    mkdirSync(this.dir, { recursive: true });
    const run = RunDb.create(this.fileFor(meta.id), meta);
    this.open.set(meta.id, run);
    return run;
  }

  get(id: string): RunDb {
    const known = this.open.get(id);
    if (known) return known;
    if (!this.ids().includes(id)) throw new UnknownRunError("No such run.");
    const run = RunDb.open(this.fileFor(id));
    run.rebuildIfStale();
    this.open.set(id, run);
    return run;
  }

  /** Newest first. A file that cannot be opened is listed by name, never changed. */
  list(): { items: RunSummary[]; unreadable: string[] } {
    const items: RunSummary[] = [];
    const unreadable: string[] = [];
    for (const id of this.ids()) {
      try {
        items.push(this.get(id).summary());
      } catch {
        unreadable.push(`${id}.sqlite`);
      }
    }
    return { items, unreadable };
  }

  /** The newest run of the tenant other than `exceptId`: the source of earlier results. */
  previous(tenantId: string, exceptId: string): RunDb | null {
    for (const s of this.list().items) {
      if (s.id === exceptId) continue;
      const run = this.get(s.id);
      if (run.meta().tenantId === tenantId) return run;
    }
    return null;
  }

  /** The newest run, when it stopped before its end: a new collection continues it. */
  unfinished(): RunDb | null {
    const newest = this.list().items[0];
    if (!newest || newest.state === "done") return null;
    return this.get(newest.id);
  }

  closeAll(): void {
    for (const r of this.open.values()) r.close();
    this.open.clear();
  }
}

/** One run held in memory: the demo tenant, or a test. */
export class MemoryRunSource implements RunSource {
  constructor(private readonly run: RunDb) {}

  list(): { items: RunSummary[]; unreadable: string[] } {
    return { items: [this.run.summary()], unreadable: [] };
  }

  get(id: string): RunDb {
    if (id !== this.run.meta().id) throw new UnknownRunError("No such run.");
    return this.run;
  }
}
