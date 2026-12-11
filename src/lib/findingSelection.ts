// The findings picked for an action list or a fix script (D-016): each row key with its item. Pure;
// the Findings view keeps one selection and clears it when the filter or the run changes.
import type { ModuleId } from "../../shared/model";

/** The item a picked row belongs to: the fix needs the item's stored record. */
export interface PickedItem {
  module: ModuleId;
  itemId: string;
  title: string;
}

/** Row key (module and finding id) to its item. */
export type Selection = ReadonlyMap<string, PickedItem>;

export const NO_SELECTION: Selection = new Map();

/** A check box over several rows: none, some (shown mixed) or all of them picked. */
export type CheckState = "none" | "some" | "all";

/** The rows picked on (or taken off) together. */
export function setRows(sel: Selection, keys: readonly string[], item: PickedItem, on: boolean): Selection {
  const next = new Map(sel);
  for (const k of keys) {
    if (on) next.set(k, item);
    else next.delete(k);
  }
  return next;
}

const sameItem = (a: PickedItem, module: ModuleId, itemId: string) => a.module === module && a.itemId === itemId;

/** Takes off every picked row of one item. */
export function clearItem(sel: Selection, module: ModuleId, itemId: string): Selection {
  return new Map([...sel].filter(([, it]) => !sameItem(it, module, itemId)));
}

/** How many rows of one item are picked. */
export function pickedIn(sel: Selection, module: ModuleId, itemId: string): number {
  let n = 0;
  for (const it of sel.values()) if (sameItem(it, module, itemId)) n += 1;
  return n;
}

/** One item's check box: its picked rows against the rows it has under the filter. */
export function itemState(sel: Selection, g: { module: ModuleId; itemId: string; rows: number }): CheckState {
  const n = pickedIn(sel, g.module, g.itemId);
  if (n === 0) return "none";
  return n >= g.rows ? "all" : "some";
}

/** The header check box over the items on the page. */
export function pageState(states: readonly CheckState[]): CheckState {
  if (states.length === 0 || states.every((s) => s === "none")) return "none";
  return states.every((s) => s === "all") ? "all" : "some";
}

/** The picked rows per item, in the order they were picked: one item read per group. */
export function pickedItems(sel: Selection): { item: PickedItem; keys: string[] }[] {
  const by = new Map<string, { item: PickedItem; keys: string[] }>();
  for (const [key, item] of sel) {
    const id = JSON.stringify([item.module, item.itemId]);
    const entry = by.get(id) ?? { item, keys: [] };
    entry.keys.push(key);
    by.set(id, entry);
  }
  return [...by.values()];
}
