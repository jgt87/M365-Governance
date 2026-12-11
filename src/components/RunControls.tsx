import { useState } from "react";
import { createPortal } from "react-dom";
import { api, type RunList, type ServerStatus } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { SCAN_ICON } from "../lib/wording";
import { Icon } from "../styles/kit/react/Icon";
import { Loading } from "../styles/kit/react/Loading";
import { ScanSites } from "../modules/sharepoint/ScanSites";

type ActionKind = "signin" | "signout" | "collect";

/** One action at a time: blocks a second click, keeps the error to show. */
export function useAction(onChanged: () => Promise<void>) {
  const [busy, setBusy] = useState<ActionKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = (kind: ActionKind, fn: () => Promise<unknown>) => async () => {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      await fn();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The action failed.");
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, run };
}
export type Action = ReturnType<typeof useAction>;

interface Props {
  status: ServerStatus;
  list: RunList | null;
  selected: string | null;
  onSelect: (id: string) => void;
  action: Action;
}

/** Run choice, sign-in and the one primary action: run (or continue) a collection. */
export function RunControls({ status, list, selected, onSelect, action }: Props) {
  return (
    <div className="run-controls">
      <RunSelect list={list} onSelect={onSelect} selected={selected} />
      {status.demo ? null : <Account action={action} status={status} />}
    </div>
  );
}

function RunSelect({ list, selected, onSelect }: Pick<Props, "list" | "selected" | "onSelect">) {
  if (!list || list.items.length === 0) return null;
  return (
    <select aria-label="Run" className="kit-select" onChange={(e) => onSelect(e.target.value)} value={selected ?? ""}>
      {list.items.map((s) => (
        <option key={s.id} value={s.id}>
          {formatDateTime(s.startedAt)}{s.demo ? " (demo)" : ""}{s.scope === "selected" ? " (selected items)" : ""}{s.state === "stopped" ? " (stopped)" : ""}
        </option>
      ))}
    </select>
  );
}

function Account({ status, action }: { status: ServerStatus; action: Action }) {
  const { busy, run } = action;
  const [scanOpen, setScanOpen] = useState(false);
  if (!status.user) {
    return (
      <>
        <button aria-disabled={busy !== null || undefined} className="kit-btn kit-btn--primary" onClick={run("signin", api.signIn)} type="button">
          <Icon name="log-in" /> {busy === "signin" ? "Signing in…" : "Sign in"}
        </button>
        {/* A closed or abandoned sign-in tab: ends the wait (the server also ends it after 5 minutes). */}
        {busy === "signin" ? (
          <button className="kit-btn" onClick={() => void api.cancelSignIn()} type="button">
            Cancel sign-in
          </button>
        ) : null}
      </>
    );
  }
  const blockedBy = scanBlockedBy(status.job.status === "running", busy !== null);
  const blocked = blockedBy !== null;
  return (
    <>
      <span className="kit-muted run-controls__user" title={status.user}>{status.user}</span>
      <button className="kit-btn" onClick={run("signout", api.signOut)} type="button">
        <Icon name="log-out" /> Sign out
      </button>
      {status.modules.includes("sharepoint") ? (
        <button className="kit-btn" onClick={() => setScanOpen(true)} type="button">
          <Icon name={SCAN_ICON} /> Scan sites
        </button>
      ) : null}
      <button aria-disabled={blocked || undefined} className="kit-btn kit-btn--primary" onClick={blocked ? undefined : run("collect", () => api.collect())} type="button">
        <Icon name="refresh-cw" /> {status.resumable ? "Continue collection" : "Run collection"}
      </button>
      {/* design: rendered at the body, not inside the header band, whose white text made the
          panel's title and Close button white on white (operator, 2026-12-11). */}
      {createPortal(
        <ScanSites
          blockedBy={blockedBy}
          onClose={() => setScanOpen(false)}
          onScan={(sites) => { setScanOpen(false); void run("collect", () => api.collect({ sharepoint: sites }))(); }}
          open={scanOpen}
        />,
        document.body,
      )}
    </>
  );
}

/** Why a run or scan cannot start now, or null. Only asked when signed in: sign-in is never the cause. */
function scanBlockedBy(running: boolean, busy: boolean): string | null {
  if (running) return "A collection is running. Scan the sites when it ends.";
  return busy ? "Wait until the current action ends." : null;
}

/**
 * The collection's progress, or the last error, on its own line above the page content.
 * design: it sat in the header band, where a second line made the bar taller, moved the title and
 * the controls, and its grey and red text was unreadable on the band (operator, 2026-12-11).
 */
export function JobLine({ job, error }: { job: ServerStatus["job"]; error: string | null }) {
  if (error) return <p className="kit-error-text job-line" role="alert">{error}</p>;
  if (job.status === "running") return <p className="job-line"><Loading text={`${job.phase}${job.total ? ` ${job.done} of ${job.total}` : ""}`} /></p>;
  if (job.status === "failed") return <p className="kit-error-text job-line" role="alert">Run failed: {job.error}</p>;
  return null;
}
