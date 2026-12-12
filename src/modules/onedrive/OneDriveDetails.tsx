// OneDrive in the dashboard: the view icon and the facts of one OneDrive in the item panel. The
// panel shows the OneDrive's own table row with the table's labels and formats, so table and panel
// name and show a fact alike.
import { onedrive } from "../../../shared/modules/onedrive";
import { oneDriveBundleSchema, type OneDriveBundle } from "../../../shared/modules/onedrive/model";
import { oneDriveTitle, rowsForBundle } from "../../../shared/modules/onedrive/rows";
import { ONEDRIVES_TITLE } from "../../../shared/modules/onedrive/words";
import { viewId } from "../../../shared/registry";
import { RISK_KEY, SCANNED_EARLIER_KEY, SCANNED_KEY } from "../../../shared/viewDefs";
import { Fact } from "../../components/Facts";
import { VIEW_COLUMNS } from "../../components/viewTables";
import { guestsUi } from "../guests/GuestDetails";
import type { ItemProps, ModuleUi } from "../moduleUi";

/** The OneDrive's table row with this scan's time; the cells do not depend on the clock. */
function panelRow(bundle: OneDriveBundle, scannedAt: string | null) {
  const row = rowsForBundle(bundle, 0).rows.onedrives[0]!;
  return { ...row, cells: { ...row.cells, [SCANNED_KEY]: scannedAt, [SCANNED_EARLIER_KEY]: 0 } };
}

function OneDriveDetails({ bundle, scannedAt }: ItemProps<OneDriveBundle>) {
  const row = panelRow(bundle, scannedAt);
  // The risk column is left out: the panel lists the findings itself.
  const columns = VIEW_COLUMNS[viewId(onedrive.id, onedrive.itemView)]!.filter((c) => c.key !== RISK_KEY);
  return <dl className="kit-dl">{columns.map((c) => <Fact key={c.key} label={c.label}>{c.render(row)}</Fact>)}</dl>;
}

export const onedriveUi: ModuleUi<OneDriveBundle> = {
  icon: "hard-drive",
  about: "Every OneDrive from the usage report with its owner's account, last activity, files and storage.",
  viewIcons: { onedrives: "hard-drive" },
  // OneDrives belong to the whole tenant, in the same section as guests, groups and licenses.
  section: guestsUi.section,
  viewSections: { onedrives: ONEDRIVES_TITLE },
  parse: (b) => oneDriveBundleSchema.parse(b),
  title: (b) => oneDriveTitle(b.onedrive),
  Details: OneDriveDetails,
};
