import type { Site } from "../../shared/model";
import { RULES, type Finding } from "../../shared/riskModel";
import { formatNumber } from "../lib/format";
import { safeHref, siteFacts } from "../lib/siteFacts";
import { Drawer } from "../styles/kit/react/Drawer";
import { Icon } from "../styles/kit/react/Icon";
import { RiskBadge } from "./RiskBadge";

function Details({ site }: { site: Site }) {
  const href = safeHref(site.url);
  return (
    <dl className="kit-dl">
      <dt>Address</dt>
      <dd>
        {href ? (
          <a className="kit-link" href={href} rel="noreferrer" target="_blank">
            {site.url} <Icon label="opens in a new tab" name="external-link" />
          </a>
        ) : (
          site.url
        )}
      </dd>
      {siteFacts(site).map(([label, text]) => (
        <Fact key={label} label={label} text={text} />
      ))}
    </dl>
  );
}

function Fact({ label, text }: { label: string; text: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{text}</dd>
    </>
  );
}

export function SiteDrawer({ site, findings, onClose }: { site: Site | null; findings: Finding[]; onClose: () => void }) {
  const own = site ? findings.filter((f) => f.siteId === site.id) : [];
  return (
    <Drawer onClose={onClose} open={site !== null} title={site?.title ?? ""}>
      {site ? (
        <>
          <Details site={site} />
          <h3 className="kit-h3">Findings</h3>
          {own.length === 0 ? (
            <p className="kit-muted">No findings for this site.</p>
          ) : (
            <ul className="kit-list kit-list--plain finding-list">
              {own.map((f) => (
                <li className="finding-list__item" key={f.id}>
                  <RiskBadge level={f.level} />
                  <div className="finding-list__body">
                    <p className="finding-list__title">{RULES[f.kind].title}{f.count > 1 ? ` (${formatNumber(f.count)})` : ""}</p>
                    <p className="kit-muted finding-list__why">{RULES[f.kind].why}</p>
                    {f.target ? <p className="kit-mono finding-list__target">{f.target}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </Drawer>
  );
}
