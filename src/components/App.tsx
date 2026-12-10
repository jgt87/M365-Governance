import { useEffect, useMemo, useState } from "react";
import { deriveFindings } from "../../shared/riskModel";
import { useAppData } from "../hooks/useAppData";
import { VIEWS, type ViewId } from "../lib/wording";
import { AppShell } from "../styles/kit/react/AppShell";
import { Icon } from "../styles/kit/react/Icon";
import { Loading } from "../styles/kit/react/Loading";
import { CoverageNotice } from "./CoverageNotice";
import { RunControls } from "./RunControls";
import { SiteDrawer } from "./SiteDrawer";
import { TableView } from "./TableView";

const viewFromHash = (): ViewId => {
  const id = window.location.hash.slice(1);
  return VIEWS.some((v) => v.id === id) ? (id as ViewId) : "findings";
};

function useHashView(): ViewId {
  const [view, setView] = useState<ViewId>(viewFromHash);
  useEffect(() => {
    const on = () => setView(viewFromHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return view;
}

export function App() {
  const data = useAppData();
  const view = useHashView();
  const [siteId, setSiteId] = useState<string | null>(null);
  useEffect(() => setSiteId(null), [view]);
  const snap = data.snapshot?.state === "ready" ? data.snapshot.value : null;
  const findings = useMemo(() => (snap ? deriveFindings(snap) : []), [snap]);
  const site = snap?.sites.find((s) => s.id === siteId) ?? null;
  const links = VIEWS.map((v) => ({ href: `#${v.id}`, label: v.label, current: v.id === view, icon: <Icon name={v.icon} /> }));
  const actions = data.status.state === "ready" ? (
    <RunControls list={data.list.state === "ready" ? data.list.value : null} onChanged={data.refreshStatus} onSelect={data.setSelected} selected={data.selected} status={data.status.value} />
  ) : null;
  return (
    <AppShell actions={actions} links={links} title="M365 Governance">
      <Body data={data} />
      {snap ? (
        <>
          <CoverageNotice snapshot={snap} />
          <TableView findings={findings} key={view} onOpenSite={setSiteId} snapshot={snap} view={view} />
          <SiteDrawer findings={findings} onClose={() => setSiteId(null)} site={site} />
        </>
      ) : null}
    </AppShell>
  );
}

/** Loading, error and empty states before a snapshot is open. */
function Body({ data }: { data: ReturnType<typeof useAppData> }) {
  const { status, list } = data;
  if (status.state === "error") return <ErrorState message={status.message} onRetry={() => { void data.refreshStatus(); void data.refreshList(); }} />;
  if (list.state === "error") return <ErrorState message={list.message} onRetry={() => void data.refreshList()} />;
  if (list.state === "loading" || status.state === "loading") return <Loading text="Loading snapshots…" />;
  if (list.value.items.length === 0) return <FirstRun signedIn={status.value.user !== null} />;
  return <SnapshotState data={data} />;
}

function SnapshotState({ data }: { data: ReturnType<typeof useAppData> }) {
  const snap = data.snapshot;
  if (snap?.state === "loading") return <Loading text="Loading snapshot…" />;
  if (snap?.state === "error") return <ErrorState message={snap.message} onRetry={data.retrySnapshot} />;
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
      <p className="kit-empty__title">No snapshots yet</p>
      <p>{signedIn ? "Select Run collection to read the tenant." : "Sign in with an administrator account, then run a collection."} The tool only reads; it changes nothing in the tenant.</p>
    </div>
  );
}
