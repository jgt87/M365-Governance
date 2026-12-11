// SharePoint in the dashboard: view icons and the site facts in the item panel.
import { siteBundleSchema, type SiteBundle } from "../../../shared/modules/sharepoint/model";
import { formatDateTime } from "../../lib/format";
import { EXTERNAL_LINK_ICON, NO_VALUE } from "../../lib/wording";
import { Icon } from "../../styles/kit/react/Icon";
import type { ItemProps, ModuleUi } from "../moduleUi";
import { safeHref, siteFacts } from "./siteFacts";

function Fact({ label, text }: { label: string; text: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{text}</dd>
    </>
  );
}

function SiteDetails({ bundle, scannedAt }: ItemProps<SiteBundle>) {
  const site = bundle.site;
  const href = safeHref(site.url);
  return (
    <dl className="kit-dl">
      <dt>Address</dt>
      <dd>
        {href ? (
          <a className="kit-link" href={href} rel="noreferrer" target="_blank">
            {site.url} <Icon label="opens in a new tab" name={EXTERNAL_LINK_ICON} />
          </a>
        ) : (
          site.url
        )}
      </dd>
      {siteFacts(site).map(([label, text]) => (
        <Fact key={label} label={label} text={text} />
      ))}
      <Fact label="Scanned" text={scannedAt ? formatDateTime(scannedAt) : NO_VALUE} />
    </dl>
  );
}

export const sharepointUi: ModuleUi<SiteBundle> = {
  icon: "globe",
  about: "Sites, their owners and labels, sharing links, broad access and file labels.",
  viewIcons: { sites: "folder", links: "link", access: "users", labels: "tag" },
  viewSections: { sites: "Inventory", links: "Access and sharing", access: "Access and sharing", labels: "Protection" },
  parse: (b) => siteBundleSchema.parse(b),
  title: (b) => b.site.title,
  Details: SiteDetails,
  rescan: (b) => [b.site.url],
  rescanLabel: "Scan this site again",
  reportLabel: "Download site report",
};
