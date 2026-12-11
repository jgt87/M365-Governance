// Tenant settings in the dashboard: the view icon and the facts of the tenant in the item panel:
// each setting with its value and how it compares with the baseline, as the table shows them.
import { BASELINE } from "../../../shared/modules/tenant/baseline";
import { tenantBundleSchema, type TenantBundle } from "../../../shared/modules/tenant/model";
import { settingStates } from "../../../shared/modules/tenant/rules";
import { STATUS_WORD, TENANT_TITLE } from "../../../shared/modules/tenant/words";
import { Fact } from "../../components/Facts";
import { formatDateTime } from "../../lib/format";
import { NO_VALUE } from "../../lib/wording";
import { licensesUi } from "../licenses/LicenseDetails";
import type { ItemProps, ModuleUi } from "../moduleUi";
import { TENANT_VIEWS } from "../../../shared/modules/tenant/views";
import { SCANNED_KEY } from "../../../shared/viewDefs";

const READ_AT = TENANT_VIEWS.settings.columns.find((c) => c.key === SCANNED_KEY)!.label;

function TenantDetails({ bundle, scannedAt }: ItemProps<TenantBundle>) {
  return (
    <dl className="kit-dl">
      {settingStates(bundle.tenant).map((s) => (
        <Fact key={s.key} label={BASELINE[s.key].setting}>
          {s.value === null ? STATUS_WORD[s.status] : `${s.value} (${STATUS_WORD[s.status]})`}
        </Fact>
      ))}
      <Fact label={READ_AT}>{scannedAt ? formatDateTime(scannedAt) : NO_VALUE}</Fact>
    </dl>
  );
}

export const tenantUi: ModuleUi<TenantBundle> = {
  icon: "settings",
  about: "The SharePoint and OneDrive tenant settings, such as external sharing, default links and guest access, against a recommended baseline.",
  viewIcons: { settings: "settings" },
  // Tenant settings belong to the whole tenant, as licenses and guests do.
  section: licensesUi.section,
  viewSections: { settings: TENANT_TITLE },
  parse: (b) => tenantBundleSchema.parse(b),
  title: (b) => b.tenant.title,
  Details: TenantDetails,
};
