import { AtlasIcon } from "./AtlasIcon";
import { lazy, Suspense, useEffect, useState, type Ref } from "react";
import { documents, errorMessage } from "./documents";
import { horizonView, type HorizonSnapshot, type PageIntent } from "./horizonModel";

const Universe = lazy(() => import("./Universe"));

interface HorizonProps {
  nickname: string;
  reducedMotion?: boolean;
  universeOpen: boolean;
  universeVisit?: number;
  onUniverseOpenChange: (open: boolean) => void;
  favourites: readonly number[];
  headingRef?: Ref<HTMLHeadingElement>;
  onWrite: () => void;
  onNavigate: (intent: PageIntent) => void;
}

interface HorizonViewProps extends HorizonProps {
  snapshot: HorizonSnapshot | null;
  loading: boolean;
  error: string;
  onRefresh: () => void;
}

/** Real local metadata, with an empty state instead of example content. */
export function HorizonView({ nickname, favourites, headingRef, onWrite, onNavigate, snapshot, loading, error, onRefresh, reducedMotion = false, universeOpen, universeVisit = 0, onUniverseOpenChange }: HorizonViewProps) {
  const view = snapshot ? horizonView(snapshot) : null;
  if (universeOpen) return <section className="horizon-view" aria-label="Your personal workspace">
    <div className="genesis-heading"><div><p className="eyebrow">{nickname.trim() || "Your Universe"} / GENESIS</p><h1 ref={headingRef} tabIndex={-1}>Universe</h1></div>
      <div><button aria-label="Back to Horizon" onClick={() => onUniverseOpenChange(false)}><AtlasIcon name="horizon"/>Horizon</button><button onClick={onRefresh} disabled={loading}><AtlasIcon name="refresh"/>Refresh</button></div>
    </div>
    {loading && <p role="status" className="muted">Reading your workspace…</p>}
    {error && <p role="alert" className="editor-error">{error} Try Refresh.</p>}
    {snapshot && <Suspense fallback={<p role="status" className="muted">Preparing your universe…</p>}><Universe snapshot={snapshot} favourites={favourites} reducedMotion={reducedMotion} visit={universeVisit} onNavigate={onNavigate}/></Suspense>}
  </section>;
  return <section className="horizon-view" aria-label="Your personal workspace">
    <div className="horizon-hero">
      <div className="horizon-orbit-art" aria-hidden="true"><i /><i /><i /><b /><span /></div>
      <div className="horizon-hero-content">
        <p className="eyebrow">{nickname.trim() ? nickname.trim() : "Your Universe"}</p>
        <h1 ref={headingRef} tabIndex={-1}>Horizon</h1>
        <p>Every page starts somewhere.</p>
        <div className="horizon-hero-actions"><button className="primary-action" type="button" onClick={() => onUniverseOpenChange(true)} disabled={!snapshot}><AtlasIcon name="universe"/>Enter Universe <span aria-hidden="true">→</span></button>
        <button type="button" onClick={onWrite}><AtlasIcon name="write"/>Open writing space</button></div>
      </div>
      {view && <div className="horizon-metrics" aria-label="Workspace totals">
        <button type="button" onClick={() => onNavigate({ kind: "notebook", filter: "all" })}><strong><AtlasIcon name="pages"/>{view.pageCount}</strong><span>Pages</span></button>
        <span><strong>{view.notebookCount}</strong><span>Notebooks</span></span>
        <button type="button" onClick={() => onNavigate({ kind: "notebook", filter: "loose" })}><strong><AtlasIcon name="comet"/>{view.looseCount}</strong><span>Loose pages</span></button>
      </div>}
    </div>
    <div className="horizon-status">
      <span className="saved-indicator"><span aria-hidden="true">●</span> Local workspace</span>
      <button type="button" onClick={onRefresh} disabled={loading}><AtlasIcon name="refresh"/>Refresh</button>
    </div>
    {loading && <p role="status" className="muted">Reading your workspace…</p>}
    {error && <p role="alert" className="editor-error">{error} Try Refresh.</p>}
    {view && <div className="horizon-grid">
      <section className="horizon-worlds" aria-labelledby="horizon-worlds">
        <div className="horizon-section-heading"><h2 id="horizon-worlds">Your notebooks</h2><span className="muted">{view.notebookCount}</span></div>
        {view.worlds.length === 0 ? <div className="horizon-empty">
          <p>No notebooks yet.</p>
          <button type="button" onClick={() => onNavigate({ kind: "notebook", filter: "all" })}><AtlasIcon name="notebook"/>Open notebooks</button>
        </div> : <div className="horizon-world-grid">
          {view.worlds.map(world => <button type="button" className="horizon-world" key={world.id}
            onClick={() => onNavigate({ kind: "notebook", filter: world.id })}>
            <span className="horizon-world-icon" aria-hidden="true"><AtlasIcon name="planet"/></span>
            <strong>{world.name}</strong>
            <span className="muted">{world.count} {world.count === 1 ? "page" : "pages"}</span>
            <span className="horizon-world-arrow" aria-hidden="true">↗</span>
          </button>)}
        </div>}
      </section>
      <section className="horizon-recents" aria-labelledby="horizon-recents">
        <div className="horizon-section-heading"><h2 id="horizon-recents">Recent pages</h2></div>
        {snapshot && snapshot.pages.some(page => favourites.includes(page.id)) && <div className="horizon-recent-list horizon-favourites">
          <strong>★ Favourites</strong>
          {snapshot.pages.filter(page => favourites.includes(page.id)).map(page => <button key={page.id} type="button" onClick={() => onNavigate({ kind: "page", id: page.id })}><AtlasIcon name="favourite"/>{page.title}</button>)}
        </div>}
        {view.recent.length === 0 ? <div className="horizon-empty"><p>Your pages will appear here.</p><button type="button" onClick={onWrite}><AtlasIcon name="write"/>Start writing</button></div>
          : <div className="horizon-recent-list">
            {view.recent.map(page => <button key={page.id} type="button" onClick={() => onNavigate({ kind: "page", id: page.id })}>
              <AtlasIcon name={page.notebookId === null ? "comet" : "page"}/>
              <span><strong>{page.title}</strong><small>{page.notebookName}</small></span>
              <span aria-hidden="true" className="muted">→</span>
            </button>)}
          </div>}
      </section>
    </div>}
  </section>;
}

export default function Horizon(props: HorizonProps) {
  const [snapshot, setSnapshot] = useState<HorizonSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void Promise.all([documents.list(), documents.notebooks(), documents.regions()]).then(([pages, notebooks, regions]) => {
      if (active) setSnapshot({ pages, notebooks, regions });
    }).catch(failure => {
      if (active) { setSnapshot(null); setError(errorMessage(failure)); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);
  return <HorizonView {...props} snapshot={snapshot} loading={loading} error={error} onRefresh={() => setRefresh(value => value + 1)} />;
}
