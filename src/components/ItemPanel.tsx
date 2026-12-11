// The item panel: one site, team, mailbox … with its findings. The module shows its own facts;
// the findings list is the same for every module.
import { useEffect, useState } from "react";
import type { ModuleId } from "../../shared/model";
import { moduleDef, ruleFor } from "../../shared/registry";
import { errorText, type Load } from "../hooks/useAppData";
import { api, type ItemDetail } from "../lib/api";
import { formatDate, formatNumber } from "../lib/format";
import { DOWNLOAD_ICON, REPORT_HINT, SCAN_ICON } from "../lib/wording";
import { moduleUi } from "../modules/registry";
import { Drawer } from "../styles/kit/react/Drawer";
import { Icon } from "../styles/kit/react/Icon";
import { Loading } from "../styles/kit/react/Loading";
import { ItemSections } from "./ItemSections";
import { RiskBadge } from "./RiskBadge";

/** The item a row opens. */
export interface ItemRef {
  module: ModuleId;
  itemId: string;
}

/** The loaded item, its bundle checked by its module. */
type Loaded = { detail: ItemDetail; bundle: unknown };

function useItem(runId: string, item: ItemRef | null): Load<Loaded> | null {
  const [d, setD] = useState<Load<Loaded> | null>(null);
  const module = item?.module;
  const itemId = item?.itemId;
  useEffect(() => {
    if (!module || !itemId) return setD(null);
    let live = true;
    setD({ state: "loading" });
    api.item(runId, module, itemId).then(
      (detail) => live && setD({ state: "ready", value: { detail, bundle: moduleUi(module).parse(detail.bundle) } }),
      (err: unknown) => live && setD({ state: "error", message: errorText(err) }),
    );
    return () => { live = false; };
  }, [runId, module, itemId]);
  return d;
}

/** `onRescan` is absent in demo mode or when nobody is signed in. */
export function ItemPanel({ runId, item, onClose, onRescan }: { runId: string; item: ItemRef | null; onClose: () => void; onRescan?: (module: ModuleId, names: string[]) => void }) {
  const d = useItem(runId, item);
  const title = d?.state === "ready" ? moduleUi(d.value.detail.module).title(d.value.bundle) : "";
  return (
    <Drawer onClose={onClose} open={item !== null} title={title}>
      {d?.state === "loading" ? <Loading text="Loading…" /> : null}
      {d?.state === "error" ? <p className="kit-error-text" role="alert">{d.message}</p> : null}
      {d?.state === "ready" && item ? <ItemBody itemId={item.itemId} loaded={d.value} onRescan={onRescan} runId={runId} /> : null}
    </Drawer>
  );
}

function ItemBody({ loaded, onRescan, runId, itemId }: { loaded: Loaded; onRescan?: (module: ModuleId, names: string[]) => void; runId: string; itemId: string }) {
  const { detail, bundle } = loaded;
  const ui = moduleUi(detail.module);
  const names = ui.rescan?.(bundle);
  return (
    <>
      <ui.Details bundle={bundle} scannedAt={detail.scannedAt} />
      <div className="kit-toolbar">
        {onRescan && names ? (
          <button className="kit-btn" onClick={() => onRescan(detail.module, names)} type="button">
            <Icon name={SCAN_ICON} /> {ui.rescanLabel ?? "Scan again"}
          </button>
        ) : null}
        {ui.reportLabel ? <ReportLink label={ui.reportLabel} module={detail.module} runId={runId} itemId={itemId} /> : null}
      </div>
      <Findings detail={detail} />
      <ItemSections sections={moduleDef(detail.module).sections(bundle)} />
    </>
  );
}

/** One HTML file for the item's owner; the operator uploads or sends it (D-006). */
function ReportLink({ label, module, runId, itemId }: { label: string; module: ModuleId; runId: string; itemId: string }) {
  return (
    <a className="kit-btn" download href={api.reportUrl(runId, module, itemId)} title={REPORT_HINT}>
      <Icon name={DOWNLOAD_ICON} /> {label}
    </a>
  );
}

function Findings({ detail }: { detail: ItemDetail }) {
  return (
    <>
      <h3 className="kit-h3">Findings</h3>
      {detail.findings.length === 0 ? (
        <p className="kit-muted">No findings.</p>
      ) : (
        <ul className="kit-list kit-list--plain finding-list">
          {detail.findings.map((f) => {
            const rule = ruleFor(f.module, f.kind);
            return (
              <li className="finding-list__item" key={f.id}>
                <RiskBadge level={f.level} />
                <div className="finding-list__body">
                  <p className="finding-list__title">{rule?.title ?? f.kind}{f.count > 1 ? ` (${formatNumber(f.count)})` : ""}</p>
                  <p className="kit-muted finding-list__why">{rule?.why ?? ""}</p>
                  {f.target ? <p className="kit-mono finding-list__target">{f.target}</p> : null}
                  {f.firstSeen ? <p className="kit-muted finding-list__seen">First seen {formatDate(f.firstSeen)}</p> : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
