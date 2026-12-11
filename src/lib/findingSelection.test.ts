import { describe, expect, it } from "vitest";
import { clearItem, itemState, NO_SELECTION, pageState, pickedIn, pickedItems, setRows, type PickedItem } from "./findingSelection";

const A: PickedItem = { module: "sharepoint", itemId: "a", title: "Projects" };
const B: PickedItem = { module: "sharepoint", itemId: "b", title: "Finance" };

describe("finding selection", () => {
  it("picks and takes off rows of an item", () => {
    let s = setRows(NO_SELECTION, ["k1", "k2"], A, true);
    s = setRows(s, ["k3"], B, true);
    expect(pickedIn(s, "sharepoint", "a")).toBe(2);
    s = setRows(s, ["k1"], A, false);
    expect(pickedIn(s, "sharepoint", "a")).toBe(1);
    expect(clearItem(s, "sharepoint", "a").size).toBe(1);
    expect(NO_SELECTION.size).toBe(0);
  });

  it("shows an item as none, some (mixed) or all against its rows", () => {
    const s = setRows(NO_SELECTION, ["k1"], A, true);
    expect(itemState(s, { module: "sharepoint", itemId: "a", rows: 2 })).toBe("some");
    expect(itemState(s, { module: "sharepoint", itemId: "a", rows: 1 })).toBe("all");
    expect(itemState(s, { module: "sharepoint", itemId: "b", rows: 1 })).toBe("none");
  });

  it("makes the header mixed when some items are picked", () => {
    expect(pageState([])).toBe("none");
    expect(pageState(["none", "none"])).toBe("none");
    expect(pageState(["all", "none"])).toBe("some");
    expect(pageState(["some"])).toBe("some");
    expect(pageState(["all", "all"])).toBe("all");
  });

  it("groups the picked rows per item, in pick order", () => {
    const s = setRows(setRows(setRows(NO_SELECTION, ["k1"], A, true), ["k2"], B, true), ["k3"], A, true);
    expect(pickedItems(s)).toEqual([{ item: A, keys: ["k1", "k3"] }, { item: B, keys: ["k2"] }]);
  });
});
