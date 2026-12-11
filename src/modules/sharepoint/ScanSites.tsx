// "Scan sites": paste site addresses or import a CSV, then scan only those sites. The other
// sites keep their earlier results in the new run (D-007).
import { useId, useMemo, useState } from "react";
import { MAX_SELECTED_SITES } from "../../../shared/modules/sharepoint/model";
import { SP_NOUN } from "../../../shared/modules/sharepoint/words";
import { formatCount, formatNumber } from "../../lib/format";
import { parseSiteList } from "./siteList";
import { SCAN_ICON } from "../../lib/wording";
import { Drawer } from "../../styles/kit/react/Drawer";
import { DropZone } from "../../styles/kit/react/DropZone";
import { Icon } from "../../styles/kit/react/Icon";

const MAX_FILE_BYTES = 5_000_000;

/** `blockedBy`: why a scan cannot start now, or null. */
export function ScanSites({ open, onClose, onScan, blockedBy }: { open: boolean; onClose: () => void; onScan: (sites: string[]) => void; blockedBy: string | null }) {
  const [text, setText] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const list = useMemo(() => parseSiteList(text), [text]);
  const id = useId();
  const take = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    if (f.size > MAX_FILE_BYTES) return setFileError(`${f.name} is larger than 5 MB. Split the list, then import each part.`);
    setFileError(null);
    setText(await f.text());
  };
  const ready = list.sites.length > 0 && blockedBy === null;
  return (
    <Drawer onClose={onClose} open={open} title="Scan sites">
      <p className="kit-muted">Scan only these sites now. Other sites keep the results of the last run. At most {formatNumber(MAX_SELECTED_SITES)} sites.</p>
      <div className="kit-field">
        <label className="kit-label" htmlFor={id}>Site addresses</label>
        <textarea className="kit-textarea scan-sites__text" id={id} onChange={(e) => setText(e.target.value)} placeholder="https://contoso.sharepoint.com/sites/finance" rows={8} value={text} />
      </div>
      <DropZone accept=".csv,.txt" hint="or click to choose a CSV file" label="Import a CSV file" multiple={false} onFiles={(f) => void take(f)} title="Drop a CSV file here" />
      {fileError ? <p className="kit-error-text" role="alert">{fileError}</p> : null}
      <ListSummary list={list} />
      <button aria-disabled={!ready || undefined} className="kit-btn kit-btn--primary" onClick={() => ready && onScan(list.sites)} type="button">
        <Icon name={SCAN_ICON} /> {list.sites.length ? `Scan ${formatCount(list.sites.length, SP_NOUN.site)}` : "Scan sites"}
      </button>
      {blockedBy ? <p className="kit-muted">{blockedBy}</p> : null}
    </Drawer>
  );
}

function ListSummary({ list }: { list: ReturnType<typeof parseSiteList> }) {
  return (
    <div aria-live="polite" className="scan-sites__summary">
      {list.rejected.length ? (
        <p className="kit-error-text">
          Left out, not https on a sharepoint.com host ({formatNumber(list.rejected.length)}): {list.rejected.slice(0, 3).join(", ")}
          {list.rejected.length > 3 ? ", …" : ""}
        </p>
      ) : null}
      {list.overLimit ? <p className="kit-error-text">{formatCount(list.overLimit, SP_NOUN.site)} over the limit left out.</p> : null}
    </div>
  );
}
