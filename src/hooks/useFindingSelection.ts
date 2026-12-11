// The Findings view's picked findings (D-016). A row picks one finding; an item's check box picks
// every row it has under the filter (read from the server a page at a time); the header picks the
// items on the page. A change of run or filter clears the pick, and an answer that arrives after
// that is dropped (code rules: state).
import { useEffect, useRef, useState } from "react";
import type { GroupRow } from "../../shared/model";
import type { Row } from "../../shared/rows";
import { isColumn } from "../../shared/registry";
import { RISK_KEY } from "../../shared/viewDefs";
import { clearItem, itemState, NO_SELECTION, pageState, setRows, type CheckState, type PickedItem, type Selection } from "../lib/findingSelection";
import { api, type RowRequest } from "../lib/api";
import { errorText } from "./useAppData";

/** The most rows one request reads (the server's limit). */
const KEY_PAGE = 500;

/** Every row key of one item under the filter. */
async function itemKeys(runId: string, req: RowRequest, g: GroupRow): Promise<string[]> {
  const sort = isColumn(req.view, req.sort) ? req.sort : RISK_KEY;
  const keys: string[] = [];
  for (let offset = 0; ; offset += KEY_PAGE) {
    const p = await api.rows(runId, { ...req, sort, offset, limit: KEY_PAGE, item: { module: g.module, id: g.itemId } });
    keys.push(...p.rows.map((r) => r.key));
    if (p.rows.length === 0 || keys.length >= p.total) return keys;
  }
}

const picked = (g: GroupRow): PickedItem => ({ module: g.module, itemId: g.itemId, title: g.title });

export interface FindingPicker {
  sel: Selection;
  error: string | null;
  busy: boolean;
  clear: () => void;
  item: (g: GroupRow) => CheckState;
  page: (groups: GroupRow[]) => CheckState;
  row: (r: Row) => boolean;
  setRow: (r: Row, g: GroupRow, on: boolean) => void;
  setItems: (groups: GroupRow[], on: boolean) => void;
}

export function useFindingSelection(runId: string, req: RowRequest): FindingPicker {
  const [sel, setSel] = useState<Selection>(NO_SELECTION);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const gen = useRef(0);
  const clear = () => {
    gen.current += 1;
    setSel(NO_SELECTION);
    setBusy(0);
    setError(null);
  };
  // A new run or filter: the picked rows may no longer match what the table shows.
  useEffect(clear, [runId, req.view, req.text, req.levels.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  const setItems = (groups: GroupRow[], on: boolean) => {
    setError(null);
    if (!on) return setSel((s) => groups.reduce((acc, g) => clearItem(acc, g.module, g.itemId), s));
    const mine = gen.current;
    for (const g of groups) {
      setBusy((n) => n + 1);
      itemKeys(runId, req, g).then(
        (keys) => mine === gen.current && setSel((s) => setRows(s, keys, picked(g), true)),
        (err: unknown) => mine === gen.current && setError(errorText(err)),
      ).finally(() => mine === gen.current && setBusy((n) => n - 1));
    }
  };

  return {
    sel, error, busy: busy > 0, clear, setItems,
    item: (g) => itemState(sel, g),
    page: (groups) => pageState(groups.map((g) => itemState(sel, g))),
    row: (r) => sel.has(r.key),
    setRow: (r, g, on) => setSel((s) => setRows(s, [r.key], picked(g), on)),
  };
}
