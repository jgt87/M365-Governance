import { useState, type ReactNode } from "react";
import { RISK_LEVELS, type RiskLevel, type RunState } from "../../shared/model";
import type { Row } from "../../shared/rows";
import { FINDING_KEY, FINDINGS_VIEW, isColumn, VIEW_DEFS, viewModule, type ViewId } from "../../shared/registry";
import { RISK_KEY } from "../../shared/viewDefs";
import type { Load } from "../hooks/useAppData";
import { useFindingSelection, type FindingPicker } from "../hooks/useFindingSelection";
import { PAGE_SIZE, useGroups, useRows, type RowFilter } from "../hooks/useRows";
import { api } from "../lib/api";
import { formatCount, formatNumber } from "../lib/format";
import { DOWNLOAD_ICON, EMPTY_TABLE_TEXT, RISK_WORD } from "../lib/wording";
import { Icon } from "../styles/kit/react/Icon";
import { MultiSelect } from "../styles/kit/react/MultiSelect";
import { DataTable, type Sort } from "./DataTable";
import { FixBar } from "./FixBar";
import { GroupTable, type GroupPick } from "./GroupTable";
import type { ItemRef } from "./ItemPanel";
import { moduleUi } from "../modules/registry";
import { VIEW_COLUMNS } from "./viewTables";

const LEVEL_OPTIONS = RISK_LEVELS.map((l) => ({ value: l, label: RISK_WORD[l] }));
const START: RowFilter = { text: "", levels: [], sort: RISK_KEY, dir: "desc", page: 0 };

interface ViewProps {
  runId: string;
  view: ViewId;
  onOpenItem: (item: ItemRef) => void;
  /** A line under the intro about this run (the changes view: what it compares with). */
  note?: string;
  /** The run's state: an empty table of a run that did not read everything says so. */
  runState: RunState;
}

/** What the view parts share: the filter, its setter and a retry counter. */
function useViewState() {
  const [f, setF] = useState<RowFilter>(START);
  const [attempt, setAttempt] = useState(0);
  const set = (patch: Partial<RowFilter>) => setF((o) => ({ ...o, page: 0, ...patch }));
  return { f, set, setPage: (page: number) => setF((o) => ({ ...o, page })), attempt, retry: () => setAttempt((n) => n + 1) };
}

/** One view: filter bar, one page from the server, pager, and CSV export of every matching row. A
 *  grouped view shows one row per item; its export still has one line per row. */
export function TableView(p: ViewProps) {
  return VIEW_DEFS[p.view]!.group ? <GroupedView {...p} /> : <FlatView {...p} />;
}

function ViewHead({ view, note }: { view: ViewId; note?: string }) {
  const def = VIEW_DEFS[view]!;
  return (
    <div className="view__head">
      <h1 className="kit-h1" id={`${view}-title`} tabIndex={-1}>{def.title}</h1>
      <p className="kit-muted view__intro">{def.intro}{note ? ` ${note}` : ""}</p>
    </div>
  );
}

/** The module's summary above the table, when the view has one (ModuleUi.viewSummary). */
function ViewSummary({ runId, view }: { runId: string; view: ViewId }) {
  const module = viewModule(view);
  const Summary = module ? moduleUi(module).viewSummary?.[view.slice(module.length + 1)] : undefined;
  return Summary ? <Summary runId={runId} /> : null;
}

function FlatView({ runId, view, onOpenItem, note, runState }: ViewProps) {
  const def = VIEW_DEFS[view]!;
  const s = useViewState();
  const { page } = useRows(runId, view, s.f, s.attempt);
  const ready = page.state === "ready" ? page.value : null;
  return (
    <section aria-labelledby={`${view}-title`} className="view">
      <ViewHead note={note} view={view} />
      <ViewSummary runId={runId} view={view} />
      <Toolbar count={ready ? formatCount(ready.total, def.noun) : ""} f={s.f} rows={ready?.total ?? null} runId={runId} set={s.set} view={view} />
      <LoadError page={page} onRetry={s.retry} />
      <DataTable
        busy={page.state === "loading"}
        caption={def.title}
        columns={VIEW_COLUMNS[view]}
        empty={<EmptyRows f={s.f} loading={page.state === "loading"} onClear={() => s.set({ text: "", levels: [] })} runState={runState} />}
        onOpen={(r) => onOpenItem({ module: r.module, itemId: r.itemId })}
        onSort={(x: Sort) => s.set({ sort: x.key, dir: x.dir })}
        rows={ready?.rows ?? []}
        sort={{ key: s.f.sort, dir: s.f.dir }}
      />
      <Pager onPage={s.setPage} page={s.f.page} total={ready?.total ?? 0} />
    </section>
  );
}

function GroupedView({ runId, view, onOpenItem, note, runState }: ViewProps) {
  const def = VIEW_DEFS[view]!;
  const s = useViewState();
  const { page, req } = useGroups(runId, view, s.f, s.attempt);
  const ready = page.state === "ready" ? page.value : null;
  const count = ready ? `${formatCount(ready.total, def.group!.noun)} · ${formatCount(ready.rows, def.noun)}` : "";
  // Fix actions (D-016) start from findings only: the Findings view gets the check boxes and the bar.
  const fix = fixParts(view, runId, useFindingSelection(runId, req));
  return (
    <section aria-labelledby={`${view}-title`} className="view">
      <ViewHead note={note} view={view} />
      <Toolbar count={count} f={s.f} rows={ready?.rows ?? null} runId={runId} set={s.set} view={view} />
      {fix.bar}
      <LoadError page={page} onRetry={s.retry} />
      <GroupTable
        pick={fix.pick}
        busy={page.state === "loading"}
        empty={<EmptyRows f={s.f} loading={page.state === "loading"} onClear={() => s.set({ text: "", levels: [] })} runState={runState} />}
        groups={ready?.groups ?? []}
        onOpen={(g) => onOpenItem({ module: g.module, itemId: g.itemId })}
        onSort={(x: Sort) => s.set({ sort: x.key, dir: x.dir })}
        req={req}
        runId={runId}
        sort={{ key: s.f.sort, dir: s.f.dir }}
      />
      <Pager onPage={s.setPage} page={s.f.page} total={ready?.total ?? 0} />
    </section>
  );
}

/** The bar and the check boxes, in the Findings view only. */
function fixParts(view: ViewId, runId: string, picker: FindingPicker): { bar: ReactNode; pick: GroupPick | undefined } {
  if (view !== FINDINGS_VIEW) return { bar: null, pick: undefined };
  return { bar: <FixBar picker={picker} runId={runId} />, pick: groupPick(picker) };
}

/** A row box's name: the finding and where it is. */
const rowLabel = (r: Row): string => `Select ${[r.cells[FINDING_KEY], r.cells.target].filter((v) => v !== null && v !== undefined && v !== "").join(", ")}`;

/** The table's view of the picks: item and header boxes, and a row box per finding. */
function groupPick(p: FindingPicker): GroupPick {
  return {
    item: p.item, page: p.page, setItems: p.setItems, busy: p.busy,
    rows: (g) => ({
      has: p.row,
      set: (r, on) => p.setRow(r, g, on),
      label: rowLabel,
    }),
  };
}

function LoadError({ page, onRetry }: { page: Load<unknown>; onRetry: () => void }) {
  return page.state === "error" ? <RowsError message={page.message} onRetry={onRetry} /> : null;
}

/** The export sorts by a column of the rows; a group sort key (the count) sorts it by risk. */
function exportSort(view: ViewId, sort: string): string {
  return isColumn(view, sort) ? sort : RISK_KEY;
}

function Toolbar({ view, runId, f, set, count, rows }: { view: ViewId; runId: string; f: RowFilter; set: (p: Partial<RowFilter>) => void; count: string; rows: number | null }) {
  const def = VIEW_DEFS[view]!;
  const href = rows ? api.exportUrl(runId, { view, text: f.text, levels: f.levels, sort: exportSort(view, f.sort), dir: f.dir }) : undefined;
  return (
    <div className="kit-toolbar">
      <input aria-label={`Filter ${def.title.toLowerCase()}`} className="kit-input view__filter" onChange={(e) => set({ text: e.target.value })} placeholder="Filter" type="search" value={f.text} />
      <MultiSelect label="Risk" onChange={(v) => set({ levels: v as RiskLevel[] })} options={LEVEL_OPTIONS} value={f.levels} />
      <span className="kit-muted view__count" role="status">{count}</span>
      <a aria-disabled={!href || undefined} className="kit-btn view__export" download href={href}>
        <Icon name={DOWNLOAD_ICON} />
        Export CSV
      </a>
    </div>
  );
}

function RowsError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="kit-notice kit-notice--error" role="alert">
      <div>
        <p className="kit-notice__title">Could not load the rows</p>
        <p>{message}</p>
      </div>
      <div className="kit-notice__actions">
        <button className="kit-btn" onClick={onRetry} type="button">Retry</button>
      </div>
    </div>
  );
}

function Pager({ total, page, onPage }: { total: number; page: number; onPage: (p: number) => void }) {
  if (total <= PAGE_SIZE) return null;
  const last = Math.ceil(total / PAGE_SIZE) - 1;
  const from = page * PAGE_SIZE + 1;
  const to = Math.min(total, from + PAGE_SIZE - 1);
  return (
    <nav aria-label="Pages" className="kit-pager">
      <span aria-live="polite" className="kit-pager__info">{`${formatNumber(from)}–${formatNumber(to)} of ${formatNumber(total)}`}</span>
      <button aria-disabled={page === 0 || undefined} className="kit-btn kit-btn--sm" onClick={() => page > 0 && onPage(page - 1)} type="button">
        <Icon name="chevron-left" /> Previous
      </button>
      <button aria-disabled={page >= last || undefined} className="kit-btn kit-btn--sm" onClick={() => page < last && onPage(page + 1)} type="button">
        Next <Icon name="chevron-right" />
      </button>
    </nav>
  );
}

function EmptyRows({ f, loading, onClear, runState }: { f: RowFilter; loading: boolean; onClear: () => void; runState: RunState }) {
  const filtered = f.text !== "" || f.levels.length > 0;
  if (loading) return <p className="kit-empty" role="status">Loading…</p>;
  if (!filtered) return <p className="kit-empty">{EMPTY_TABLE_TEXT[runState]}</p>;
  return (
    <div className="kit-empty">
      <p className="kit-empty__title">No rows match the filter.</p>
      <button className="kit-btn kit-btn--sm" onClick={onClear} type="button">
        Clear filter
      </button>
    </div>
  );
}
