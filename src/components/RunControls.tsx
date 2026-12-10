import { useState } from "react";
import { api, type ServerStatus, type SnapshotList } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { Icon } from "../styles/kit/react/Icon";
import { Loading } from "../styles/kit/react/Loading";

type ActionKind = "signin" | "signout" | "collect";

/** One action at a time: blocks a second click, keeps the error to show. */
function useAction(onChanged: () => Promise<void>) {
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

interface Props {
  status: ServerStatus;
  list: SnapshotList | null;
  selected: string | null;
  onSelect: (id: string) => void;
  onChanged: () => Promise<void>;
}

/** Snapshot choice, sign-in and the one primary action: run a collection. */
export function RunControls({ status, list, selected, onSelect, onChanged }: Props) {
  const action = useAction(onChanged);
  return (
    <div className="run-controls">
      <SnapshotSelect list={list} onSelect={onSelect} selected={selected} />
      {status.demo ? null : <Account action={action} status={status} />}
      <JobLine error={action.error} job={status.job} />
    </div>
  );
}

function SnapshotSelect({ list, selected, onSelect }: Pick<Props, "list" | "selected" | "onSelect">) {
  if (!list || list.items.length === 0) return null;
  return (
    <select aria-label="Snapshot" className="kit-select" onChange={(e) => onSelect(e.target.value)} value={selected ?? ""}>
      {list.items.map((s) => (
        <option key={s.id} value={s.id}>
          {formatDateTime(s.startedAt)}{s.demo ? " (demo)" : ""}
        </option>
      ))}
    </select>
  );
}

function Account({ status, action }: { status: ServerStatus; action: ReturnType<typeof useAction> }) {
  const { busy, run } = action;
  if (!status.user) {
    return (
      <button aria-disabled={busy !== null || undefined} className="kit-btn kit-btn--primary" onClick={run("signin", api.signIn)} type="button">
        <Icon name="log-in" /> {busy === "signin" ? "Signing in…" : "Sign in"}
      </button>
    );
  }
  const blocked = status.job.status === "running" || busy !== null;
  return (
    <>
      <span className="kit-muted run-controls__user" title={status.user}>{status.user}</span>
      <button className="kit-btn" onClick={run("signout", api.signOut)} type="button">
        <Icon name="log-out" /> Sign out
      </button>
      <button aria-disabled={blocked || undefined} className="kit-btn kit-btn--primary" onClick={blocked ? undefined : run("collect", api.collect)} type="button">
        <Icon name="refresh-cw" /> Run collection
      </button>
    </>
  );
}

function JobLine({ job, error }: { job: ServerStatus["job"]; error: string | null }) {
  if (error) return <p className="kit-error-text run-controls__msg" role="alert">{error}</p>;
  if (job.status === "running") return <Loading text={`${job.phase}${job.total ? ` ${job.done} of ${job.total}` : ""}`} />;
  if (job.status === "failed") return <p className="kit-error-text run-controls__msg" role="alert">Run failed: {job.error}</p>;
  return null;
}
