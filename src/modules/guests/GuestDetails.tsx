// Guests in the dashboard: the view icon and the facts of one guest in the item panel. The panel
// shows the guest's own table row, column by column, with the table's labels and formats, so table
// and panel name and show a fact alike.
import { guestBundleSchema, type GuestBundle } from "../../../shared/modules/guests/model";
import { rowsForBundle } from "../../../shared/modules/guests/rows";
import { GUESTS_TITLE } from "../../../shared/modules/guests/words";
import { viewId } from "../../../shared/registry";
import { RISK_KEY, SCANNED_EARLIER_KEY, SCANNED_KEY } from "../../../shared/viewDefs";
import { Fact } from "../../components/Facts";
import { VIEW_COLUMNS } from "../../components/viewTables";
import type { ItemProps, ModuleUi } from "../moduleUi";

function GuestDetails({ bundle, scannedAt }: ItemProps<GuestBundle>) {
  // The cells do not depend on the time; only the risk level does, and the panel lists findings itself.
  const row = rowsForBundle(bundle, 0).rows.guests[0]!;
  const shown = { ...row, cells: { ...row.cells, [SCANNED_KEY]: scannedAt, [SCANNED_EARLIER_KEY]: 0 } };
  return (
    <dl className="kit-dl">
      {VIEW_COLUMNS[viewId("guests", "guests")]!.filter((c) => c.key !== RISK_KEY).map((c) => (
        <Fact key={c.key} label={c.label}>{c.render(shown)}</Fact>
      ))}
    </dl>
  );
}

export const guestsUi: ModuleUi<GuestBundle> = {
  icon: "user-plus",
  about: "Guest users with their invite state, when they were added, their last sign-in and the groups they are a member of.",
  viewIcons: { guests: "user-plus" },
  // Guests belong to the whole tenant (Entra ID), as licenses do.
  section: { title: "Microsoft 365", icon: "building-2" },
  viewSections: { guests: GUESTS_TITLE },
  parse: (b) => guestBundleSchema.parse(b),
  title: (b) => b.guest.name,
  Details: GuestDetails,
};
