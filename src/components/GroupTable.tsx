// A grouped view (D-014): one row per item (site) with its top risk, name, a tag per kind of row
// and the number of rows; the expand button shows the item's rows below it, with the same filter.
import { Fragment, useState } from "react";
import type { GroupRow, GroupTag } from "../../shared/model";
import { VIEW_DEFS } from "../../shared/registry";
import { GROUP_ROWS_KEY, RISK_COLUMN, RISK_KEY } from "../../shared/viewDefs";
import type { RowRequest } from "../lib/api";
import { formatCount, formatNumber } from "../lib/format";
import { RISK_ICON, RISK_WORD } from "../lib/wording";
import { Icon } from "../styles/kit/react/Icon";
import type { CheckState } from "../lib/findingSelection";
import { nextSort, SortMark, type RowSelect, type Sort } from "./DataTable";
import { GroupRows } from "./GroupRows";
import { RiskBadge } from "./RiskBadge";
import { SelectBox } from "./SelectBox";

export interface GroupTableProps {
  runId: string;
  req: RowRequest;
  groups: GroupRow[];
  sort: Sort;
  onSort: (s: Sort) => void;
  onOpen: (g: { module: GroupRow["module"]; itemId: string }) => void;
  empty: React.ReactNode;
  busy: boolean;
  /** Check boxes per item and per row (the Findings view's picks); none when absent. */
  pick?: GroupPick;
}

/** Picking items and their rows; the table only shows and forwards it. */
export interface GroupPick {
  item: (g: GroupRow) => CheckState;
  page: (groups: GroupRow[]) => CheckState;
  setItems: (groups: GroupRow[], on: boolean) => void;
  rows: (g: GroupRow) => RowSelect;
  busy: boolean;
}

/** The header check box over the items on this page. */
function PageBox({ pick, groups }: { pick: GroupPick; groups: GroupRow[] }) {
  return (
    <th className="kit-table__select" scope="col">
      <SelectBox busy={pick.busy} label="Select every finding on this page" onChange={(on) => pick.setItems(groups, on)} state={pick.page(groups)} />
    </th>
  );
}

export function GroupTable(p: GroupTableProps) {
  const g = VIEW_DEFS[p.req.view]!.group!;
  const span = p.pick ? 6 : 5;
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) => setOpen((s) => (s.has(key) ? new Set([...s].filter((k) => k !== key)) : new Set([...s, key])));
  const heads = [
    { key: RISK_KEY, label: RISK_COLUMN.label },
    { key: g.title, label: g.noun[0]!.toUpperCase() + g.noun.slice(1) },
    { key: null, label: g.tagLabel },
    { key: GROUP_ROWS_KEY, label: "Count", num: true },
  ];
  return (
    <div aria-busy={p.busy || undefined} className="kit-table-wrap kit-table-wrap--scroll view__table">
      <table className="kit-table group-table">
        <caption className="kit-sr-only">{VIEW_DEFS[p.req.view]!.title}</caption>
        <thead>
          <tr>
            {p.pick ? <PageBox groups={p.groups} pick={p.pick} /> : null}
            <th className="group-table__toggle" scope="col">
              <span className="kit-sr-only">Expand</span>
            </th>
            {heads.map((h) => (
              <th aria-sort={h.key && p.sort.key === h.key ? (p.sort.dir === "asc" ? "ascending" : "descending") : undefined} className={h.num ? "kit-num" : undefined} key={h.label} scope="col">
                {h.key ? (
                  <button className="kit-table__sort" onClick={() => p.onSort(nextSort(p.sort, h.key!))} type="button">
                    {h.label}
                    <SortMark dir={p.sort.key === h.key ? p.sort.dir : null} />
                  </button>
                ) : (
                  h.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {p.groups.length === 0 ? (
            <tr>
              <td colSpan={span}>{p.empty}</td>
            </tr>
          ) : (
            p.groups.map((row) => (
              <Fragment key={row.key}>
                <GroupLine expanded={open.has(row.key)} noun={VIEW_DEFS[p.req.view]!.noun} onOpen={() => p.onOpen(row)} onToggle={() => toggle(row.key)} pick={p.pick} row={row} />
                {open.has(row.key) ? (
                  <tr className="group-table__detail">
                    <td colSpan={span} id={`group-${row.key}`}>
                      <GroupRows item={row} onOpen={() => p.onOpen(row)} req={p.req} runId={p.runId} select={p.pick?.rows(row)} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

/** One group row: the whole row expands; the name opens the item's panel. */
function GroupLine({ row, expanded, noun, onToggle, onOpen, pick }: { row: GroupRow; expanded: boolean; noun: string; onToggle: () => void; onOpen: () => void; pick?: GroupPick }) {
  const state = pick?.item(row) ?? "none";
  return (
    <tr aria-selected={pick ? state === "all" : undefined} className="data-row--open" onClick={onToggle}>
      {pick ? (
        <td className="kit-table__select">
          <SelectBox busy={pick.busy} label={`Select the ${formatCount(row.rows, noun)} of ${row.title}`} onChange={(on) => pick.setItems([row], on)} state={state} />
        </td>
      ) : null}
      <td className="group-table__toggle">
        <button
          aria-controls={`group-${row.key}`}
          aria-expanded={expanded}
          aria-label={`${expanded ? "Hide" : "Show"} the ${formatCount(row.rows, noun)} of ${row.title}`}
          className="kit-btn kit-btn--ghost kit-btn--icon kit-btn--sm group-table__chevron"
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          type="button"
        >
          <Icon name="chevron-down" />
        </button>
      </td>
      <td>
        <RiskBadge level={row.level} />
      </td>
      <td>
        <button
          className="table-open"
          onClick={(e) => {
            e.stopPropagation();
            onOpen();
          }}
          type="button"
        >
          {row.title}
        </button>
      </td>
      <td>
        <Tags tags={row.tags} />
      </td>
      <td className="kit-num">{formatNumber(row.rows)}</td>
    </tr>
  );
}

/** One tag per kind of row: its risk as an icon (with the word for screen readers), its name and count. */
function Tags({ tags }: { tags: GroupTag[] }) {
  return (
    <ul className="group-tags">
      {tags.map((t) => (
        <li className={`group-tag${t.level ? ` group-tag--${t.level}` : ""}`} key={t.value}>
          {t.level ? (
            <>
              <Icon name={RISK_ICON[t.level]} />
              <span className="kit-sr-only">{`${RISK_WORD[t.level]}: `}</span>
            </>
          ) : null}
          <span className="group-tag__name">{t.value}</span>
          <span className="group-tag__count">{formatNumber(t.count)}</span>
        </li>
      ))}
    </ul>
  );
}
