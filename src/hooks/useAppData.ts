// Server status, the snapshot list and the open snapshot. Session state only; nothing is stored.
// A late answer for a snapshot that is no longer selected is dropped.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Snapshot } from "../../shared/model";
import { api, type ServerStatus, type SnapshotList } from "../lib/api";

export type Load<T> = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; value: T };

const POLL_MS = 2000;

const errorText = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong.");

export function useAppData() {
  const [status, setStatus] = useState<Load<ServerStatus>>({ state: "loading" });
  const [list, setList] = useState<Load<SnapshotList>>({ state: "loading" });
  const [selected, setSelected] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<Load<Snapshot> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const current = useRef<string | null>(null);
  const retrySnapshot = useCallback(() => setAttempt((n) => n + 1), []);

  const refreshList = useCallback(async () => {
    try {
      const l = await api.snapshots();
      setList({ state: "ready", value: l });
      setSelected((s) => s ?? l.items[0]?.id ?? null);
    } catch (err) {
      setList({ state: "error", message: errorText(err) });
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      setStatus({ state: "ready", value: await api.status() });
    } catch (err) {
      setStatus({ state: "error", message: errorText(err) });
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
    void refreshList();
  }, [refreshStatus, refreshList]);

  useEffect(() => {
    current.current = selected;
    if (!selected) return setSnapshot(null);
    setSnapshot({ state: "loading" });
    api.snapshot(selected).then(
      (value) => current.current === selected && setSnapshot({ state: "ready", value }),
      (err: unknown) => current.current === selected && setSnapshot({ state: "error", message: errorText(err) }),
    );
  }, [selected, attempt]);

  const job = status.state === "ready" ? status.value.job : null;
  useJobPolling(job?.status === "running", refreshStatus, async () => {
    await refreshList();
    if (job?.snapshotId) setSelected(job.snapshotId);
  }, job);

  return { status, list, selected, setSelected, snapshot, refreshStatus, refreshList, retrySnapshot };
}

/** Polls while a run is running; when it ends, loads the list once and opens the new snapshot. */
function useJobPolling(running: boolean, poll: () => Promise<void>, onEnd: () => Promise<void>, job: ServerStatus["job"] | null) {
  const wasRunning = useRef(false);
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => void poll(), POLL_MS);
    return () => window.clearInterval(t);
  }, [running, poll]);
  useEffect(() => {
    if (wasRunning.current && !running && job?.status === "done") void onEnd();
    wasRunning.current = running;
  }, [running, job, onEnd]);
}
