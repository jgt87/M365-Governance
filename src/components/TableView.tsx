import { useMemo, useState } from "react";
import type { Snapshot } from "../../shared/model";
import { RISK_LEVELS, type Finding, type RiskLevel } from "../../shared/riskModel";
import { csvFileName, toCsv } from "../lib/csv";
import { formatCount } from "../lib/format";
import { filterRows, type Row } from "../lib/tableModel";
import { RISK_WORD, type ViewId } from "../lib/wording";
import { Icon } from "../styles/kit/react/Icon";
import { MultiSelect } from "../styles/kit/react/MultiSelect";
import { DataTable } from "./DataTable";
import { csvValue, VIEW_TABLES } from "./viewTables";

const LEVEL_OPTIONS = RISK_LEVELS.map((l) => ({ value: l, label: RISK_WORD[l] }));

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** One view: filter bar, the table, and CSV export of the rows that are shown. */
export function TableView({ view, snapshot, findings, onOpenSite }: { view: ViewId; snapshot: Snapshot; findings: Finding[]; onOpenSite: (siteId: string) => void }) {
  const def = VIEW_TABLES[view];
  const [query, setQuery] = useState("");
  const [levels, setLevels] = useState<string[]>([]);
  const all = useMemo(() => def.rows(snapshot, findings), [def, snapshot, findings]);
  const rows = useMemo(() => filterRows(all, query, levels.length ? (levels as RiskLevel[]) : null), [all, query, levels]);
  const exportCsv = () => {
    const header = def.columns.map((c) => c.label);
    download(csvFileName(def.title, snapshot.id), toCsv(header, rows.map((r: Row) => def.columns.map((c) => csvValue(r, c.key)))));
  };
  const filtered = rows.length !== all.length;
  return (
    <section aria-labelledby={`${view}-title`} className="view">
      <h1 className="kit-h1" id={`${view}-title`}>{def.title}</h1>
      <p className="kit-muted view__intro">{def.intro}</p>
      <div className="kit-toolbar">
        <input aria-label={`Filter ${def.title.toLowerCase()}`} className="kit-input view__filter" onChange={(e) => setQuery(e.target.value)} placeholder="Filter" type="search" value={query} />
        <MultiSelect label="Risk" onChange={setLevels} options={LEVEL_OPTIONS} value={levels} />
        <span className="kit-muted view__count" role="status">
          {filtered ? `${rows.length} of ${formatCount(all.length, def.noun)}` : formatCount(all.length, def.noun)}
        </span>
        <button aria-disabled={rows.length === 0 || undefined} className="kit-btn view__export" onClick={() => rows.length > 0 && exportCsv()} type="button">
          <Icon name="download" />
          Export CSV
        </button>
      </div>
      <DataTable
        caption={def.title}
        columns={def.columns}
        empty={<EmptyRows filtered={filtered} onClear={() => { setQuery(""); setLevels([]); }} />}
        onOpen={(r) => onOpenSite(r.siteId)}
        rows={rows}
      />
    </section>
  );
}

function EmptyRows({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  if (!filtered) return <p className="kit-empty">Nothing found in this snapshot.</p>;
  return (
    <div className="kit-empty">
      <p className="kit-empty__title">No rows match the filter.</p>
      <button className="kit-btn kit-btn--sm" onClick={onClear} type="button">
        Clear filter
      </button>
    </div>
  );
}
