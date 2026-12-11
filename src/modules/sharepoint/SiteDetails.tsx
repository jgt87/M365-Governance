// SharePoint in the dashboard: view icons and the site facts in the item panel.
import { siteBundleSchema, type SiteBundle } from "../../../shared/modules/sharepoint/model";
import { formatDateTime } from "../../lib/format";
import { EXTERNAL_LINK_ICON, NO_VALUE } from "../../lib/wording";
import { Fact } from "../../components/Facts";
import { Icon } from "../../styles/kit/react/Icon";
import type { ItemProps, ModuleUi } from "../moduleUi";
import { SitesSummary } from "./ExposureSummary";
import { safeHref, siteFacts } from "./siteFacts";
import { sitePsFacts } from "./sitePsFacts";
import { StorageSummary } from "./StorageSummary";

function SiteDetails({ bundle, scannedAt }: ItemProps<SiteBundle>) {
  const site = bundle.site;
  const href = safeHref(site.url);
  return (
    <dl className="kit-dl">
      <Fact label="Address">
        {href ? (
          <a className="kit-link" href={href} rel="noreferrer" target="_blank">
            {site.url} <Icon label="opens in a new tab" name={EXTERNAL_LINK_ICON} />
          </a>
        ) : (
          site.url
        )}
      </Fact>
      {[...siteFacts(site), ...sitePsFacts(bundle.ps)].map(([label, text]) => (
        <Fact key={label} label={label}>{text}</Fact>
      ))}
      <Fact label="Scanned">{scannedAt ? formatDateTime(scannedAt) : NO_VALUE}</Fact>
    </dl>
  );
}

export const sharepointUi: ModuleUi<SiteBundle> = {
  icon: "globe",
  about: "Sites, their owners and labels, sharing links, broad access and file labels.",
  // design: "package" stands in for a storage icon until one is added to src/lib/icons.ts.
  viewIcons: { sites: "folder", storage: "hard-drive", links: "link", access: "users", labels: "tag" },
  viewSections: { sites: "Inventory", storage: "Inventory", links: "Access and sharing", access: "Access and sharing", labels: "Protection" },
  parse: (b) => siteBundleSchema.parse(b),
  title: (b) => b.site.title,
  Details: SiteDetails,
  rescan: (b) => [b.site.url],
  rescanLabel: "Scan this site again",
  reportLabel: "Download site report",
  viewSummary: { sites: SitesSummary, storage: StorageSummary },
};
