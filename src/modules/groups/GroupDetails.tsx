// Groups and Teams in the dashboard: the view icon and the facts of one group in the item panel. The
// panel shows the group's own table row with the table's labels and formats, so table and panel
// name and show a fact alike.
import { groups } from "../../../shared/modules/groups";
import { groupBundleSchema, type GroupBundle } from "../../../shared/modules/groups/model";
import { rowsForBundle } from "../../../shared/modules/groups/rows";
import { GROUPS_VIEW_TITLE } from "../../../shared/modules/groups/words";
import { viewId } from "../../../shared/registry";
import { RISK_KEY, SCANNED_EARLIER_KEY, SCANNED_KEY } from "../../../shared/viewDefs";
import { Fact } from "../../components/Facts";
import { VIEW_COLUMNS } from "../../components/viewTables";
import { guestsUi } from "../guests/GuestDetails";
import type { ItemProps, ModuleUi } from "../moduleUi";

/** The group's table row with this scan's time; the cells do not depend on the clock. */
function panelRow(bundle: GroupBundle, scannedAt: string | null) {
  const row = rowsForBundle(bundle, 0).rows.groups[0]!;
  return { ...row, cells: { ...row.cells, [SCANNED_KEY]: scannedAt, [SCANNED_EARLIER_KEY]: 0 } };
}

function GroupDetails({ bundle, scannedAt }: ItemProps<GroupBundle>) {
  const row = panelRow(bundle, scannedAt);
  // The risk column is left out: the panel lists the findings itself.
  const columns = VIEW_COLUMNS[viewId(groups.id, groups.itemView)]!.filter((c) => c.key !== RISK_KEY);
  return <dl className="kit-dl">{columns.map((c) => <Fact key={c.key} label={c.label}>{c.render(row)}</Fact>)}</dl>;
}

export const groupsUi: ModuleUi<GroupBundle> = {
  icon: "users",
  about: "Microsoft 365 groups and their teams with owners, members, guests, visibility, created date and last activity from the usage reports.",
  viewIcons: { groups: "users" },
  // Groups belong to the whole tenant, in the same section as guests and licenses.
  section: guestsUi.section,
  viewSections: { groups: GROUPS_VIEW_TITLE },
  parse: (b) => groupBundleSchema.parse(b),
  title: (b) => b.group.name,
  Details: GroupDetails,
};
