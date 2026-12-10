// One page from the server: table rows, or a grouped view's group rows. The filter text waits
// 250 ms after the last key; an answer for a request that is no longer the current one is dropped
// (code rules: state).
import { useEffect, useMemo, useRef, useState } from "react";
import type { GroupsPage, RiskLevel, RowsPage } from "../../shared/model";
import type { ViewId } from "../../shared/registry";
import { api, type RowRequest } from "../lib/api";
import { errorText, type Load } from "./useAppData";

export const PAGE_SIZE = 100;
const DEBOUNCE_MS = 250;

export interface RowFilter {
  text: string;
  levels: RiskLevel[];
  sort: string;
  dir: "asc" | "desc";
  page: number;
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** A page and the request it answers: the filter as the server applied it (debounced text). */
export interface Paged<T> {
  page: Load<T>;
  req: RowRequest;
}

function usePage<T>(load: (runId: string, r: RowRequest) => Promise<T>, runId: string, view: ViewId, f: RowFilter, attempt: number): Paged<T> {
  const text = useDebounced(f.text, DEBOUNCE_MS);
  const [page, setPage] = useState<Load<T>>({ state: "loading" });
  const seq = useRef(0);
  const levels = f.levels.join(",");
  const req = useMemo<RowRequest>(
    () => ({ view, text, levels: levels ? (levels.split(",") as RiskLevel[]) : [], sort: f.sort, dir: f.dir, offset: f.page * PAGE_SIZE, limit: PAGE_SIZE }),
    [view, text, levels, f.sort, f.dir, f.page],
  );
  useEffect(() => {
    const mine = ++seq.current;
    setPage((p) => (p.state === "ready" ? p : { state: "loading" }));
    load(runId, req).then(
      (value) => mine === seq.current && setPage({ state: "ready", value }),
      (err: unknown) => mine === seq.current && setPage({ state: "error", message: errorText(err) }),
    );
  }, [load, runId, req, attempt]);
  return { page, req };
}

export const useRows = (runId: string, view: ViewId, f: RowFilter, attempt: number): Paged<RowsPage> => usePage(api.rows, runId, view, f, attempt);

export const useGroups = (runId: string, view: ViewId, f: RowFilter, attempt: number): Paged<GroupsPage> => usePage(api.groups, runId, view, f, attempt);
