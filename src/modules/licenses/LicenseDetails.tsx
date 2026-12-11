// Licenses in the dashboard: view icons and the facts of one product or user in the item panel.
// The panel shows the item's own table row, column by column, with the table's labels and formats,
// so table and panel name and show a fact alike.
import { Fragment } from "react";
import { licenseBundleSchema, type LicenseBundle } from "../../../shared/modules/licenses/model";
import { rowsForBundle } from "../../../shared/modules/licenses/rows";
import type { LicViewKey } from "../../../shared/modules/licenses/views";
import { viewId } from "../../../shared/registry";
import { RISK_KEY, SCANNED_EARLIER_KEY, SCANNED_KEY } from "../../../shared/viewDefs";
import { VIEW_COLUMNS } from "../../components/viewTables";
import type { ItemProps, ModuleUi } from "../moduleUi";

function LicenseDetails({ bundle, scannedAt }: ItemProps<LicenseBundle>) {
  const view: LicViewKey = bundle.kind === "product" ? "products" : "users";
  // The cells do not depend on the time; only the risk level does, and the panel lists findings itself.
  const row = rowsForBundle(bundle, 0).rows[view][0]!;
  const shown = { ...row, cells: { ...row.cells, [SCANNED_KEY]: scannedAt, [SCANNED_EARLIER_KEY]: 0 } };
  return (
    <dl className="kit-dl">
      {VIEW_COLUMNS[viewId("licenses", view)]!.filter((c) => c.key !== RISK_KEY).map((c) => (
        <Fragment key={c.key}>
          <dt>{c.label}</dt>
          <dd>{c.render(shown)}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

export const licensesUi: ModuleUi<LicenseBundle> = {
  icon: "id-card",
  about: "Products with licenses bought, assigned and unused, and the licensed users with their last use and sign-in.",
  viewIcons: { products: "package", users: "user-round" },
  // Licenses belong to the whole tenant, not to SharePoint: a section that Entra ID or other tenant
  // modules can join later.
  section: { title: "Microsoft 365", icon: "building-2" },
  viewSections: { products: "Licenses", users: "Licenses" },
  parse: (b) => licenseBundleSchema.parse(b),
  title: (b) => (b.kind === "product" ? b.product.title : b.user.name),
  Details: LicenseDetails,
};
