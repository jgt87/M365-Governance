// One run in one SQLite file (node:sqlite, D-007), for every module. An item (a site, a team, a
// mailbox …) and everything read for it is stored as one bundle; the table rows of every view
// are built from it when it is stored, so the dashboard pages through 120,000 items and millions
// of rows without loading them. The rows are built again when any module's rules change
// or the way rows are built change (ROWS_VERSION), so a changed rule applies to old runs too. Only the module named in a call
// reads its bundles; this file never looks inside one.
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { findingKey, type ItemFinding } from "../../shared/findings";
import type { CollectError, Coverage, GroupRow, GroupsPage, GroupTag, ModuleId, RequestFailure, Requests, RunDetail, RunState, RunSummary } from "../../shared/model";
import { CHANGE_KEY, CHANGES_VIEW, FINDINGS_VIEW, FIRST_SEEN_KEY, moduleDef, RULES_VERSION, VIEW_DEFS, viewId, VIEW_IDS, type ViewId } from "../../shared/registry";
import { findingRows, levelRank, rankLevel, searchText, type Row } from "../../shared/rows";
import { GROUP_ROWS_KEY, MODULE_KEY, RISK_KEY, SCANNED_EARLIER_KEY, SCANNED_KEY } from "../../shared/viewDefs";
import { CHANGE_WORD, NO_VALUE, TAG_JOIN, type Change } from "../../shared/words";

/** The rules of every module, and how rows are built here: "rows=2" adds the scan time to item rows;
 *  "rows=3" adds the SharePoint labels cell for files that cannot take a label; "rows=5": "Scan due" for a site waiting for a scan;
 *  "rows=6": exposure score and Copilot risk on SharePoint site rows; "rows=7": the SharePoint Storage view;
 *  "rows=8": PowerShell facts (D-026): tenant settings say "not connected" or show the PowerShell value, the
 *  licensed users get the "Shared mailbox" cell, SharePoint sites get the PowerShell findings. */
const ROWS_VERSION = `${RULES_VERSION};rows=8`;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS items (module TEXT NOT NULL, id TEXT NOT NULL, ord INTEGER NOT NULL,
  readability TEXT NOT NULL, priority INTEGER NOT NULL, scanned_at TEXT, bundle TEXT NOT NULL,
  PRIMARY KEY (module, id));
CREATE INDEX IF NOT EXISTS items_pending ON items (module, readability, priority DESC, ord);
CREATE TABLE IF NOT EXISTS errors (module TEXT NOT NULL, item_id TEXT, step TEXT NOT NULL, message TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rows (view TEXT NOT NULL, key TEXT NOT NULL, module TEXT NOT NULL, item_id TEXT NOT NULL,
  level INTEGER NOT NULL, cells TEXT NOT NULL, search TEXT NOT NULL, PRIMARY KEY (view, key));
CREATE INDEX IF NOT EXISTS rows_view_level ON rows (view, level);
CREATE INDEX IF NOT EXISTS rows_item ON rows (module, item_id);
CREATE INDEX IF NOT EXISTS rows_view_item ON rows (view, module, item_id, level);
CREATE TABLE IF NOT EXISTS first_seen (key TEXT PRIMARY KEY, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS carried (module TEXT NOT NULL, id TEXT NOT NULL, since TEXT NOT NULL, PRIMARY KEY (module, id));
CREATE TABLE IF NOT EXISTS request_failures (status INTEGER NOT NULL, place TEXT NOT NULL, outcome TEXT NOT NULL,
  requests INTEGER NOT NULL, tries INTEGER NOT NULL, last_at TEXT NOT NULL, message TEXT NOT NULL,
  PRIMARY KEY (status, place, outcome));
`;

/** Items copied per step from an earlier run (carryForward). */
const CARRY_CHUNK = 1000;

/** How many kinds of failed request the run detail lists; the totals count all. */
export const REQUESTS_SHOWN = 20;
/** The stored status of a request that got no answer (a key column cannot hold NULL well). */
const NO_ANSWER = 0;

/** What the changes view of a run compares with (RunDetail.compare). */
export type Compare = RunDetail["compare"];

/** Writes one row of the changes view: the finding's row with its change and first-seen date. */
type ChangeWriter = (r: Row, c: Change, at: string) => void;

/** Sorts and indexes never spill to %TEMP%, which is outside the encrypted data folder (D-010). */
const TEMP_IN_MEMORY = "PRAGMA temp_store = MEMORY;";

export interface RunMeta {
  id: string;
  demo: boolean;
  tenantId: string;
  tenantDomain: string;
  startedAt: string;
  finishedAt: string | null;
  state: RunState;
  scope: RunSummary["scope"];
  /** The modules this run reads. */
  modules: ModuleId[];
  /** Items named per module for a scan of only those (keys as the module stores them). */
  selected: Partial<Record<ModuleId, string[]>>;
  /** Module values a continued run needs again (SharePoint: its host). */
  context: Partial<Record<ModuleId, Record<string, string>>>;
}

export interface RowQuery {
  view: ViewId;
  text: string;
  levels: RowLevel[];
  sort: string;
  dir: "asc" | "desc";
  offset: number;
  limit: number;
  /** Only the rows of this item: a group row opened in a grouped view. */
  item?: { module: ModuleId; id: string };
}
type RowLevel = NonNullable<Row["level"]>;

/** A stored item: its bundle as the module wrote it, and when it was scanned. */
export interface Stored<B = unknown> {
  bundle: B;
  scannedAt: string | null;
}

/** `LIKE` pattern for a text, with its own wildcards escaped. */
export function likePattern(text: string): string {
  return `%${text.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

type RowRecord = { key: string; module: string; item_id: string; level: number; cells: string };

function toRow(r: RowRecord): Row {
  return { key: r.key, module: r.module as ModuleId, itemId: r.item_id, level: rankLevel(Number(r.level)), cells: JSON.parse(r.cells) as Row["cells"] };
}

export class RunDb {
  private constructor(private readonly db: DatabaseSync) {}

  /** A new run file (or ":memory:"); refuses an existing run. */
  static create(file: string, meta: RunMeta): RunDb {
    const run = new RunDb(new DatabaseSync(file));
    run.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
    run.db.exec(TEMP_IN_MEMORY);
    run.db.exec(SCHEMA);
    if (run.db.prepare("SELECT count(*) AS n FROM meta").get()!.n !== 0) {
      run.close();
      throw new Error(`Run ${meta.id} exists already.`);
    }
    run.setMeta({ ...meta });
    run.setValue("rulesVersion", ROWS_VERSION);
    return run;
  }

  static open(file: string): RunDb {
    const run = new RunDb(new DatabaseSync(file));
    run.db.exec(TEMP_IN_MEMORY);
    run.db.exec(SCHEMA);
    run.meta();
    return run;
  }

  close(): void {
    this.db.close();
  }

  private setValue(key: string, value: unknown): void {
    this.db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)").run(key, JSON.stringify(value));
  }

  setMeta(patch: Partial<RunMeta>): void {
    this.transaction(() => {
      for (const [k, v] of Object.entries(patch)) this.setValue(k, v);
    });
  }

  meta(): RunMeta {
    const all = this.db.prepare("SELECT key, value FROM meta").all() as { key: string; value: string }[];
    const m = Object.fromEntries(all.map((r) => [r.key, JSON.parse(r.value) as unknown]));
    if (typeof m.id !== "string" || !Array.isArray(m.modules)) throw new Error("This run file has no run data, or comes from an older version.");
    return m as unknown as RunMeta;
  }

  private transaction(fn: () => void): void {
    this.db.exec("BEGIN");
    try {
      fn();
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  private now(): number {
    return Date.parse(this.meta().startedAt);
  }

  /** Stores a module's items with their records, replacing what was stored for them; rows follow. */
  putItems(module: ModuleId, bundles: unknown[], scannedAt: string | null): void {
    const now = this.now();
    const ord = Number(this.db.prepare("SELECT coalesce(max(ord), -1) AS n FROM items").get()!.n) + 1;
    this.transaction(() => bundles.forEach((b, i) => this.putOne(module, b, scannedAt, ord + i, now)));
  }

  private putOne(module: ModuleId, bundle: unknown, scannedAt: string | null, ord: number, now: number): void {
    const item = moduleDef(module).item(bundle);
    this.db
      .prepare(`INSERT INTO items (module, id, ord, readability, priority, scanned_at, bundle) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(module, id) DO UPDATE SET readability = excluded.readability, priority = excluded.priority,
        scanned_at = excluded.scanned_at, bundle = excluded.bundle`)
      .run(module, item.id, ord, item.readability, item.priority, scannedAt, JSON.stringify(bundle));
    this.putRows(module, bundle, scannedAt, now);
    this.db.prepare("DELETE FROM carried WHERE module = ? AND id = ?").run(module, item.id);
  }

  /**
   * Copies every item of an earlier run that this run does not hold, with its own scan date, marked
   * as kept from that run: the newest run holds every item ever read, its newest results (operator,
   * 2026-12-11: "always append + update"). An item the run lists or scans later replaces its copy
   * (putItems). `since`: when the item was last listed; kept over runs that carry it again.
   */
  carryForward(module: ModuleId, from: RunDb): number {
    const since = from.meta().startedAt;
    const has = this.db.prepare("SELECT 1 FROM items WHERE module = ? AND id = ?");
    const mark = this.db.prepare("INSERT OR REPLACE INTO carried (module, id, since) VALUES (?, ?, ?)");
    let n = 0;
    for (let offset = 0; ; offset += CARRY_CHUNK) {
      const part = from.storedItems(module, offset, CARRY_CHUNK).filter((s) => !has.get(module, s.id));
      if (!part.length && from.itemCount(module) <= offset) return n;
      const byScan = new Map<string | null, typeof part>();
      for (const s of part) byScan.set(s.scannedAt, [...(byScan.get(s.scannedAt) ?? []), s]);
      for (const [at, list] of byScan) this.putItems(module, list.map((s) => s.bundle), at);
      this.transaction(() => part.forEach((s) => mark.run(module, s.id, from.carriedSince(module, s.id) ?? since)));
      n += part.length;
    }
  }

  /** When an item kept from an earlier run was last listed; null when this run listed or scanned it. */
  carriedSince(module: ModuleId, id: string): string | null {
    const r = this.db.prepare("SELECT since FROM carried WHERE module = ? AND id = ?").get(module, id) as { since: string } | undefined;
    return r?.since ?? null;
  }

  /** A page of a module's items in their order: id, bundle (checked with the module's schema) and scan date. */
  storedItems(module: ModuleId, offset: number, limit: number): { id: string; bundle: unknown; scannedAt: string | null }[] {
    const rows = this.db.prepare("SELECT id, bundle, scanned_at FROM items WHERE module = ? ORDER BY ord LIMIT ? OFFSET ?").all(module, limit, offset) as { id: string; bundle: string; scanned_at: string | null }[];
    return rows.map((r) => ({ id: r.id, bundle: moduleDef(module).bundleSchema.parse(JSON.parse(r.bundle)), scannedAt: r.scanned_at }));
  }

  private putRows(module: ModuleId, bundle: unknown, scannedAt: string | null, now: number): void {
    const def = moduleDef(module);
    const item = def.item(bundle);
    this.db.prepare("DELETE FROM rows WHERE module = ? AND item_id = ?").run(module, item.id);
    const put = this.rowWriter();
    const { findings, rows } = def.rowsFor(bundle, now);
    for (const r of findingRows(module, findings, item.title, def.rules)) put(FINDINGS_VIEW, r);
    const scan = { [SCANNED_KEY]: scannedAt, [SCANNED_EARLIER_KEY]: scannedAt !== null && scannedAt < this.meta().startedAt ? 1 : 0 };
    for (const [key, list] of Object.entries(rows)) {
      for (const r of list) put(viewId(module, key), key === def.itemView ? { ...r, cells: { ...r.cells, ...scan } } : r);
    }
  }

  /** Stores one row of a view, with its search text. */
  private rowWriter(): (view: ViewId, r: Row) => void {
    const insert = this.db.prepare("INSERT OR REPLACE INTO rows (view, key, module, item_id, level, cells, search) VALUES (?, ?, ?, ?, ?, ?, ?)");
    return (view, r) => insert.run(view, r.key, r.module, r.itemId, levelRank(r.level), JSON.stringify(r.cells), searchText(r));
  }

  private value<T>(key: string): T | undefined {
    const r = this.db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
    return r ? (JSON.parse(r.value) as T) : undefined;
  }

  /** When a finding (its findings row key) was first seen, as this run knows it; null: not known here. */
  firstSeen(key: string): string | null {
    const r = this.db.prepare("SELECT at FROM first_seen WHERE key = ?").get(key) as { at: string } | undefined;
    return r?.at ?? null;
  }

  /**
   * The findings a later run compares with: this run's findings, and the ones it could not check
   * (an earlier run had them, this run did not read their item in full), so they are not lost.
   */
  private *comparable(): Generator<Row> {
    const sql = `SELECT key, module, item_id, level, cells FROM rows WHERE view = ?
      UNION ALL SELECT key, module, item_id, level, cells FROM rows WHERE view = ? AND json_extract(cells, ?) = ?`;
    for (const r of this.db.prepare(sql).iterate(FINDINGS_VIEW, CHANGES_VIEW, `$."${CHANGE_KEY}"`, CHANGE_WORD.unchecked)) yield toRow(r as RowRecord);
  }

  /**
   * Compares this run with an earlier run of the tenant (or with none): writes when each finding
   * was first seen, and the changes view's rows. Kept until the run, the earlier run or the rules
   * change, so calling it again costs one read.
   */
  compare(earlier: RunDb | null): void {
    const m = this.meta();
    const e = earlier?.meta() ?? null;
    const stamp = JSON.stringify([ROWS_VERSION, m.state, m.finishedAt, e?.id ?? null, e?.finishedAt ?? null]);
    if (this.value<string>("changesStamp") === stamp) return;
    const status: Compare["status"] = m.state !== "done" ? "unfinished" : e ? "ready" : "first";
    this.transaction(() => {
      this.db.prepare("DELETE FROM rows WHERE view = ?").run(CHANGES_VIEW);
      this.db.exec("DELETE FROM first_seen");
      if (status !== "unfinished") this.writeChanges(m.startedAt, status === "ready" ? earlier : null);
      this.setValue("compare", status === "ready" ? { status, id: e!.id, startedAt: e!.startedAt } : { status, id: null, startedAt: null });
      this.setValue("changesStamp", stamp);
    });
  }

  private writeChanges(startedAt: string, earlier: RunDb | null): void {
    const seen = this.db.prepare("INSERT OR REPLACE INTO first_seen (key, at) VALUES (?, ?)");
    const put = this.rowWriter();
    const change: ChangeWriter = (r, c, at) => put(CHANGES_VIEW, { ...r, cells: { ...r.cells, [CHANGE_KEY]: CHANGE_WORD[c], [FIRST_SEEN_KEY]: at } });
    const mark = (key: string, at: string) => seen.run(key, at);
    const findings = this.db.prepare("SELECT key, module, item_id, level, cells FROM rows WHERE view = ?").iterate(FINDINGS_VIEW);
    for (const rec of findings) {
      const r = toRow(rec as RowRecord);
      const before = earlier?.firstSeen(r.key) ?? null;
      mark(r.key, before ?? startedAt);
      // With no earlier run every finding would be new: the view stays empty instead.
      if (earlier && !before) change(r, "new", startedAt);
    }
    if (earlier) this.writeGone(earlier, change, mark);
  }

  /** The earlier run's findings this run does not have: closed, or not checked when the item was not read in full. */
  private writeGone(earlier: RunDb, change: ChangeWriter, mark: (key: string, at: string) => void): void {
    const has = this.db.prepare("SELECT 1 AS x FROM rows WHERE view = ? AND key = ?");
    const read = this.db.prepare("SELECT readability FROM items WHERE module = ? AND id = ?");
    for (const r of earlier.comparable()) {
      if (has.get(FINDINGS_VIEW, r.key)) continue;
      const at = earlier.firstSeen(r.key) ?? earlier.meta().startedAt;
      // Closed only when this run read the item in full: what was not read may still be there.
      const full = (read.get(r.module, r.itemId) as { readability: string } | undefined)?.readability === "full";
      if (!full) mark(r.key, at);
      change(r, full ? "closed" : "unchecked", at);
    }
  }

  addErrors(errors: CollectError[]): void {
    const insert = this.db.prepare("INSERT INTO errors (module, item_id, step, message) VALUES (?, ?, ?, ?)");
    this.transaction(() => errors.forEach((e) => insert.run(e.module, e.itemId, e.step, e.message)));
  }

  /** Counts one request with failed tries under its status, place and outcome (RequestFailure). */
  addRequest(f: Omit<RequestFailure, "requests">): void {
    this.db.prepare(`INSERT INTO request_failures (status, place, outcome, requests, tries, last_at, message) VALUES (?, ?, ?, 1, ?, ?, ?)
      ON CONFLICT (status, place, outcome) DO UPDATE SET requests = requests + 1, tries = tries + excluded.tries, last_at = excluded.last_at, message = excluded.message`)
      .run(f.status ?? NO_ANSWER, f.place, f.outcome, f.tries, f.lastAt, f.message.slice(0, 300));
  }

  /** The failed requests: totals, and the REQUESTS_SHOWN kinds with the most requests, failed first. */
  requests(): Requests {
    const totals = this.db.prepare("SELECT outcome, sum(requests) AS n, count(*) AS k FROM request_failures GROUP BY outcome").all() as { outcome: string; n: number; k: number }[];
    const by = (o: RequestFailure["outcome"]) => totals.find((t) => t.outcome === o);
    const rows = this.db.prepare("SELECT * FROM request_failures ORDER BY outcome = 'retried', requests DESC, place LIMIT ?").all(REQUESTS_SHOWN) as { status: number; place: string; outcome: RequestFailure["outcome"]; requests: number; tries: number; last_at: string; message: string }[];
    return {
      failed: Number(by("failed")?.n ?? 0),
      retried: Number(by("retried")?.n ?? 0),
      kinds: totals.reduce((s, t) => s + Number(t.k), 0),
      top: rows.map((r) => ({ status: r.status === NO_ANSWER ? null : Number(r.status), place: r.place, outcome: r.outcome, requests: Number(r.requests), tries: Number(r.tries), lastAt: r.last_at, message: r.message })),
    };
  }

  /** Removes the recorded errors of one item (it is scanned again). */
  clearErrors(module: ModuleId, itemId: string): void {
    this.db.prepare("DELETE FROM errors WHERE module = ? AND item_id = ?").run(module, itemId);
  }

  /** One stored item, its bundle checked with the module's schema (code rules: persistence). */
  item(module: ModuleId, id: string): Stored | null {
    const r = this.db.prepare("SELECT bundle, scanned_at FROM items WHERE module = ? AND id = ?").get(module, id) as { bundle: string; scanned_at: string | null } | undefined;
    if (!r) return null;
    return { bundle: moduleDef(module).bundleSchema.parse(JSON.parse(r.bundle)), scannedAt: r.scanned_at };
  }

  /** A module's items the detailed scan has not reached, highest priority first. */
  pending(module: ModuleId, limit: number): unknown[] {
    const rows = this.db.prepare("SELECT bundle FROM items WHERE module = ? AND readability = 'pending' ORDER BY priority DESC, ord LIMIT ?").all(module, limit) as { bundle: string }[];
    return rows.map((r) => moduleDef(module).bundleSchema.parse(JSON.parse(r.bundle)));
  }

  itemCount(module?: ModuleId): number {
    if (module) return Number(this.db.prepare("SELECT count(*) AS n FROM items WHERE module = ?").get(module)!.n);
    return Number(this.db.prepare("SELECT count(*) AS n FROM items").get()!.n);
  }

  summary(): RunSummary {
    const m = this.meta();
    return { id: m.id, demo: m.demo, tenantDomain: m.tenantDomain, startedAt: m.startedAt, finishedAt: m.finishedAt, state: m.state, modules: m.modules, scope: m.scope, items: this.itemCount() };
  }

  coverage(module: ModuleId): Coverage {
    const by = this.db.prepare("SELECT readability AS r, count(*) AS n FROM items WHERE module = ? GROUP BY readability").all(module) as { r: string; n: number }[];
    const c: Coverage = { total: 0, full: 0, partial: 0, none: 0, pending: 0, errors: 0, carried: 0, earlier: 0 };
    for (const { r, n } of by) if (r in c) c[r as keyof Coverage] = Number(n);
    c.total = c.full + c.partial + c.none + c.pending;
    c.errors = Number(this.db.prepare("SELECT count(*) AS n FROM errors WHERE module = ?").get(module)!.n);
    c.carried = Number(this.db.prepare("SELECT count(*) AS n FROM carried WHERE module = ?").get(module)!.n);
    c.earlier = Number(this.db.prepare("SELECT count(*) AS n FROM items WHERE module = ? AND scanned_at IS NOT NULL AND scanned_at < ?").get(module, this.meta().startedAt)!.n);
    return c;
  }

  detail(): RunDetail {
    const m = this.meta();
    const totals = Object.fromEntries(VIEW_IDS.map((v) => [v, 0])) as Record<string, number>;
    for (const r of this.db.prepare("SELECT view, count(*) AS n FROM rows GROUP BY view").all() as { view: string; n: number }[]) totals[r.view] = Number(r.n);
    const coverage = Object.fromEntries(m.modules.map((mod) => [mod, this.coverage(mod)]));
    // Before compare() runs: nothing compared yet.
    const compare = this.value<Compare>("compare") ?? { status: m.state === "done" ? "first" : "unfinished", id: null, startedAt: null };
    return { ...this.summary(), tenantId: m.tenantId, requests: this.requests(), coverage, totals, compare };
  }

  /** WHERE clause and parameters for a row query; the sort key is checked by the caller. */
  private where(q: Pick<RowQuery, "view" | "text" | "levels" | "item">): { sql: string; params: SQLInputValue[] } {
    const parts = ["view = ?"];
    const params: SQLInputValue[] = [q.view];
    if (q.item) {
      parts.push("module = ? AND item_id = ?");
      params.push(q.item.module, q.item.id);
    }
    if (q.levels.length) {
      parts.push(`level IN (${q.levels.map(() => "?").join(", ")})`);
      params.push(...q.levels.map(levelRank));
    }
    if (q.text.trim()) {
      parts.push("search LIKE ? ESCAPE '\\'");
      params.push(likePattern(q.text.trim()));
    }
    return { sql: parts.join(" AND "), params };
  }

  private orderBy(q: Pick<RowQuery, "sort" | "dir">): { sql: string; params: SQLInputValue[] } {
    const dir = q.dir === "asc" ? "ASC" : "DESC";
    if (q.sort === RISK_KEY) return { sql: `level ${dir}, key`, params: [] };
    if (q.sort === MODULE_KEY) return { sql: `module ${dir}, level DESC, key`, params: [] };
    // Empty values last in both directions; text without case; equal values keep a fixed order.
    const v = "json_extract(cells, ?)";
    return { sql: `(${v} IS NULL), ${v} COLLATE NOCASE ${dir}, key`, params: [`$."${q.sort}"`, `$."${q.sort}"`] };
  }

  rows(q: RowQuery): { total: number; offset: number; rows: Row[] } {
    const w = this.where(q);
    const total = Number(this.db.prepare(`SELECT count(*) AS n FROM rows WHERE ${w.sql}`).get(...w.params)!.n);
    const o = this.orderBy(q);
    const sql = `SELECT key, module, item_id, level, cells FROM rows WHERE ${w.sql} ORDER BY ${o.sql} LIMIT ? OFFSET ?`;
    const found = this.db.prepare(sql).all(...w.params, ...o.params, q.limit, q.offset) as RowRecord[];
    return { total, offset: q.offset, rows: found.map(toRow) };
  }

  /**
   * A grouped view (its ViewDef has `group`): one row per item over the rows that match the query,
   * with its top risk, name, number of rows and tags; the sort key is checked by the caller.
   */
  groups(q: RowQuery): GroupsPage {
    const g = VIEW_DEFS[q.view]?.group;
    if (!g) throw new Error(`View ${q.view} is not grouped.`);
    const w = this.where(q);
    const counts = this.db.prepare(`SELECT count(*) AS n, count(DISTINCT module || ':' || item_id) AS g FROM rows WHERE ${w.sql}`).get(...w.params)!;
    const title = `$."${g.title}"`;
    const dir = q.dir === "asc" ? "ASC" : "DESC";
    const ORDER: Record<string, string> = {
      [RISK_KEY]: `level ${dir}, title COLLATE NOCASE, module, item_id`,
      [GROUP_ROWS_KEY]: `n ${dir}, level DESC, title COLLATE NOCASE, module, item_id`,
      [g.title]: `title COLLATE NOCASE ${dir}, module, item_id`,
    };
    const sql = `SELECT module, item_id, max(level) AS level, count(*) AS n, max(json_extract(cells, ?)) AS title FROM rows WHERE ${w.sql}
      GROUP BY module, item_id ORDER BY ${ORDER[q.sort] ?? ORDER[RISK_KEY]} LIMIT ? OFFSET ?`;
    const found = this.db.prepare(sql).all(title, ...w.params, q.limit, q.offset) as { module: ModuleId; item_id: string; level: number; n: number; title: string | null }[];
    const groups = found.map((r): GroupRow => ({
      key: `${r.module}:${r.item_id}`, module: r.module, itemId: r.item_id, level: rankLevel(Number(r.level)), title: r.title ?? r.item_id, rows: Number(r.n),
      tags: this.groupTags({ ...q, item: { module: r.module, id: r.item_id } }, g.tag),
    }));
    return { total: Number(counts.g), rows: Number(counts.n), offset: q.offset, groups };
  }

  /** The tags of one group: each value of the tag cells, most rows first, with count and top risk. */
  private groupTags(q: RowQuery, cells: string[]): GroupTag[] {
    const w = this.where(q);
    const cols = cells.map((_, i) => `json_extract(cells, ?) AS t${i}`).join(", ");
    const by = cells.map((_, i) => `t${i}`).join(", ");
    const sql = `SELECT ${cols}, max(level) AS level, count(*) AS n FROM rows WHERE ${w.sql} GROUP BY ${by} ORDER BY level DESC, n DESC`;
    const found = this.db.prepare(sql).all(...cells.map((c) => `$."${c}"`), ...w.params) as Record<string, SQLInputValue>[];
    return found.map((r) => ({
      value: cells.map((_, i) => r[`t${i}`]).filter((v) => v !== null && v !== "").map(String).join(TAG_JOIN) || NO_VALUE,
      level: rankLevel(Number(r.level)),
      count: Number(r.n),
    }));
  }

  /** Every matching row, in order, for an export; read one at a time. */
  *eachRow(q: Omit<RowQuery, "offset" | "limit">): Generator<Row> {
    const w = this.where(q);
    const o = this.orderBy(q);
    const it = this.db.prepare(`SELECT key, module, item_id, level, cells FROM rows WHERE ${w.sql} ORDER BY ${o.sql}`).iterate(...w.params, ...o.params);
    for (const r of it) yield toRow(r as RowRecord);
  }

  /** One item for its panel: the bundle, its findings and when it was scanned. */
  itemDetail(module: ModuleId, id: string): { module: ModuleId; bundle: unknown; findings: ItemFinding[]; scannedAt: string | null } | null {
    const s = this.item(module, id);
    if (!s) return null;
    const { findings } = moduleDef(module).rowsFor(s.bundle, this.now());
    return { module, bundle: s.bundle, findings: findings.map((f) => ({ ...f, module, firstSeen: this.firstSeen(findingKey(module, f.id)) })), scannedAt: s.scannedAt };
  }

  /** Builds every row again when the risk rules changed since the rows were stored. */
  rebuildIfStale(): boolean {
    const stored = this.db.prepare("SELECT value FROM meta WHERE key = 'rulesVersion'").get() as { value: string } | undefined;
    if (stored && JSON.parse(stored.value) === ROWS_VERSION) return false;
    const now = this.now();
    const ids = this.db.prepare("SELECT module, id FROM items ORDER BY ord").all() as { module: ModuleId; id: string }[];
    this.transaction(() => {
      for (const { module, id } of ids) {
        const s = this.item(module, id)!;
        this.putRows(module, s.bundle, s.scannedAt, now);
      }
      this.setValue("rulesVersion", ROWS_VERSION);
    });
    return true;
  }
}
