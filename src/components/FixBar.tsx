// The bar above the Findings table (D-016, el-table: "N selected" in reserved space): how many
// findings are picked, and the two downloads built from them. The bar keeps its place when nothing
// is picked, so the table does not move. The tool only downloads the script; it never runs it.
import { useState } from "react";
import { api } from "../lib/api";
import { actionListFile, fixScriptFile, gatherInputs, type DownloadFile } from "../lib/fixDownload";
import { formatCount, formatNumber } from "../lib/format";
import { DOWNLOAD_ICON, NOUN } from "../lib/wording";
import { errorText } from "../hooks/useAppData";
import type { FindingPicker } from "../hooks/useFindingSelection";
import { Icon } from "../styles/kit/react/Icon";

/** Saves text as a file through the browser's download. */
function save(f: DownloadFile): void {
  const url = URL.createObjectURL(new Blob([f.text], { type: f.type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = f.name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Kind = "csv" | "ps1";

/** Reads the picked items and builds one of the two files. */
async function build(kind: Kind, runId: string, picker: FindingPicker): Promise<{ file: DownloadFile; missing: number }> {
  const read = (module: Parameters<typeof api.item>[1], itemId: string) => api.item(runId, module, itemId);
  const { inputs, missing } = await gatherInputs(picker.sel, read);
  if (kind === "csv") return { file: actionListFile(runId, inputs), missing };
  const run = await api.run(runId);
  return { file: fixScriptFile(run, inputs, new Date().toISOString()), missing };
}

const missingText = (n: number) => (n > 0 ? `${formatCount(n, NOUN.finding)} no longer in this run and left out.` : null);

export function FixBar({ runId, picker }: { runId: string; picker: FindingPicker }) {
  const [busy, setBusy] = useState<Kind | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const n = picker.sel.size;
  const off = n === 0 || busy !== null || picker.busy;
  const run = (kind: Kind) => {
    if (off) return;
    setBusy(kind);
    setNote(null);
    build(kind, runId, picker).then(
      ({ file, missing }) => {
        save(file);
        setNote(missingText(missing));
      },
      (err: unknown) => setNote(errorText(err)),
    ).finally(() => setBusy(null));
  };
  return (
    <div className={`kit-bulk fix-bar${n === 0 ? " fix-bar--empty" : ""}`}>
      <Count n={n} />
      <DownloadButton busy={busy === "csv"} label="Action list (CSV)" off={off} onClick={() => run("csv")} />
      <DownloadButton busy={busy === "ps1"} label="Fix script (.ps1)" off={off} onClick={() => run("ps1")} />
      {n > 0 ? <button className="kit-btn kit-btn--sm kit-btn--ghost" onClick={picker.clear} type="button">Clear selection</button> : null}
      <span className="fix-bar__note" role="alert">{picker.error ?? note ?? ""}</span>
    </div>
  );
}

/** "N selected", or what the bar is for while nothing is picked. */
function Count({ n }: { n: number }) {
  return (
    <>
      <span className="kit-bulk__count" role="status">{n === 0 ? "" : `${formatNumber(n)} selected`}</span>
      {n === 0 ? <span className="kit-muted">Select findings to download an action list or a fix script. The tool never runs the script.</span> : null}
    </>
  );
}

function DownloadButton({ label, busy, off, onClick }: { label: string; busy: boolean; off: boolean; onClick: () => void }) {
  return (
    <button aria-busy={busy || undefined} aria-disabled={off || undefined} className="kit-btn kit-btn--sm" onClick={onClick} type="button">
      <Icon name={DOWNLOAD_ICON} />
      {label}
    </button>
  );
}
