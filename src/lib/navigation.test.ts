import { describe, expect, it } from "vitest";
import { MODULE_IDS } from "../../shared/model";
import { CHANGES_VIEW, FINDINGS_VIEW, VIEW_IDS } from "../../shared/registry";
import { viewsOn } from "./navigation";

const VIEWS = VIEW_IDS.map((id) => ({ id }));
const ids = (on: Parameters<typeof viewsOn>[1]) => viewsOn(VIEWS, on).map((v) => v.id);

describe("side menu by the modules that are on", () => {
  it("keeps the common views and only the views of the modules that are on", () => {
    expect(ids(["sharepoint"]).some((id) => id.startsWith("licenses/"))).toBe(false);
    expect(ids(["sharepoint"])).toContain("sharepoint/sites");
    expect(ids(["licenses"])).toEqual([FINDINGS_VIEW, CHANGES_VIEW, "licenses/products", "licenses/users"]);
    expect(ids([...MODULE_IDS])).toEqual([...VIEW_IDS]);
  });
});
