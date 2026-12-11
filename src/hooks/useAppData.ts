// Server status, the run list and the newest run's summary. Session state only; nothing is stored.
// The app shows the newest run only: it holds every item ever read, each with its newest results
// (RunDb.carryForward; operator, 2026-12-11: no run picker). A late answer for a run that is no
// longer the newest is dropped.
import { useCallback, useEffect, useRef, useState } from "react";
import type { RunDetail } from "../../shared/model";
import { api, type RunList, type ServerStatus } from "../lib/api";

export type Load<T> = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; value: T };

const POLL_MS = 2000;

export const errorText = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong.");

export function useAppData() {
  const [status, setStatus] = useState<Load<ServerStatus>>({ state: "loading" });
  const [list, setList] = useState<Load<RunList>>({ state: "loading" });
  const [selected, setSelected] = useState<string | null>(null);
  const [run, setRun] = useState<Load<RunDetail> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const current = useRef<string | null>(null);
  const retryRun = useCallback(() => setAttempt((n) => n + 1), []);

  const refreshList = useCallback(async () => {
    try {
      const l = await api.runs();
      setList({ state: "ready", value: l });
      setSelected(l.items[0]?.id ?? null);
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
    if (!selected) return setRun(null);
    setRun({ state: "loading" });
    api.run(selected).then(
      (value) => current.current === selected && setRun({ state: "ready", value }),
      (err: unknown) => current.current === selected && setRun({ state: "error", message: errorText(err) }),
    );
  }, [selected, attempt]);

  const job = status.state === "ready" ? status.value.job : null;
  useJobPolling(job?.status === "running", refreshStatus, async () => {
    await refreshList();
    retryRun();
  }, job);

  return { status, list, selected, run, refreshStatus, refreshList, retryRun };
}

export type AppData = ReturnType<typeof useAppData>;

/** Polls while a run is running; when it ends, loads the list once and opens the new run. */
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
