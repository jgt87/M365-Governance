import { useEffect, useRef, useState } from "react";
import type { ModuleId, RunDetail } from "../../shared/model";
import { CHANGES_VIEW, FINDINGS_VIEW, type ViewId } from "../../shared/registry";
import { compareText } from "../lib/compareText";
import { useAppData, type AppData } from "../hooks/useAppData";
import { api } from "../lib/api";
import { viewsOn } from "../lib/navigation";
import { VIEWS, type NavView } from "../modules/registry";
import { AppShell } from "../styles/kit/react/AppShell";
import { Icon } from "../styles/kit/react/Icon";
import { Loading } from "../styles/kit/react/Loading";
import { Settings } from "./Settings";
import { CoverageNotice } from "./CoverageNotice";
import { JobLine, RunControls, useAction, type Action } from "./RunControls";
import { ItemPanel, type ItemRef } from "./ItemPanel";
import { TableView } from "./TableView";

const viewFromHash = (): ViewId => decodeURIComponent(window.location.hash.slice(1));

/** The view in the address; the findings view when it names no view of the navigation. */
function useHashView(nav: NavView[]): ViewId {
  const [hash, setHash] = useState<ViewId>(viewFromHash);
  useEffect(() => {
    const on = () => setHash(viewFromHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return nav.some((v) => v.id === hash) ? hash : FINDINGS_VIEW;
}

const APP_TITLE = "M365 Governance";

/**
 * On a view change the page title names the view, and focus moves to its heading (or main while it
 * loads), so a screen reader says where the person is (commonshared el-app-shell; the element check
 * found focus left on the menu link and the title unchanged, 2026-12-11). Not at the first load.
 */
function useViewAnnounce(view: ViewId, label: string | undefined) {
  const first = useRef(true);
  useEffect(() => {
    document.title = label ? `${label} – ${APP_TITLE}` : APP_TITLE;
    if (first.current) {
      first.current = false;
      return;
    }
    const target = document.getElementById(`${view}-title`) ?? document.getElementById("main");
    target?.focus({ preventScroll: true });
  }, [view, label]);
}

export function App() {
  const data = useAppData();
  // Until the server state is read, every module's views; then only those of the modules that are on.
  const nav = data.status.state === "ready" ? viewsOn(VIEWS, data.status.value.modules) : VIEWS;
  const view = useHashView(nav);
  useViewAnnounce(view, nav.find((v) => v.id === view)?.label);
  const action = useAction(data.refreshStatus);
  const run = data.run?.state === "ready" ? data.run.value : null;
  const links = nav.map((v) => ({ href: `#${v.id}`, label: v.label, current: v.id === view, icon: <Icon name={v.icon} />, section: v.section, sectionIcon: v.sectionIcon ? <Icon name={v.sectionIcon} /> : undefined, subsection: v.subsection }));
  const actions = data.status.state === "ready" ? (
    <RunControls action={action} status={data.status.value} />
  ) : null;
  return (
    <AppShell actions={actions} links={links} navFooter={<Settings onChanged={() => void data.refreshStatus()} status={data.status.state === "ready" ? data.status.value : null} />} title={APP_TITLE}>
      {data.status.state === "ready" ? <JobLine error={action.error} job={data.status.value.job} /> : null}
      <Body data={data} />
      {run ? <RunView action={action} data={data} run={run} view={view} /> : null}
    </AppShell>
  );
}

function RunView({ run, view, data, action }: { run: RunDetail; view: ViewId; data: AppData; action: Action }) {
  const [item, setItem] = useState<ItemRef | null>(null);
  useEffect(() => setItem(null), [view, run.id]);
  const status = data.status.state === "ready" ? data.status.value : null;
  const canScan = status !== null && !status.demo && status.user !== null && status.job.status !== "running";
  const rescan = (module: ModuleId, names: string[]) => {
    setItem(null);
    void action.run("collect", () => api.collect({ [module]: names }))();
  };
  return (
    <>
      <CoverageNotice run={run} />
      <TableView key={`${run.id}:${view}`} note={view === CHANGES_VIEW ? compareText(run.compare) : undefined} onOpenItem={setItem} runId={run.id} runState={run.state} view={view} />
      <ItemPanel item={item} onClose={() => setItem(null)} onRescan={canScan ? rescan : undefined} runId={run.id} />
    </>
  );
}

/** Loading, error and empty states before a run is open. */
function Body({ data }: { data: AppData }) {
  const { status, list } = data;
  if (status.state === "error") return <ErrorState message={status.message} onRetry={() => { void data.refreshStatus(); void data.refreshList(); }} />;
  if (list.state === "error") return <ErrorState message={list.message} onRetry={() => void data.refreshList()} />;
  if (list.state === "loading" || status.state === "loading") return <Loading text="Loading runs…" />;
  if (list.value.items.length === 0) return <FirstRun signedIn={status.value.user !== null} />;
  if (data.run?.state === "loading") return <Loading text="Loading run…" />;
  if (data.run?.state === "error") return <ErrorState message={data.run.message} onRetry={data.retryRun} />;
  return null;
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="kit-notice kit-notice--error" role="alert">
      <div>
        <p className="kit-notice__title">Could not load the data</p>
        <p>{message}</p>
      </div>
      <div className="kit-notice__actions">
        <button className="kit-btn" onClick={onRetry} type="button">Retry</button>
      </div>
    </div>
  );
}

function FirstRun({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="kit-empty">
      <p className="kit-empty__title">No runs yet</p>
      <p>{signedIn ? "Select Run collection to read the tenant." : "Sign in with an administrator account, then run a collection."} The tool only reads; it changes nothing in the tenant.</p>
    </div>
  );
}
