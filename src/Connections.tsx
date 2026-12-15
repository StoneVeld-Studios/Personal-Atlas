import { AtlasIcon } from "./AtlasIcon";
import { useState, type Ref } from "react";
import { connectionRoutes, type ConnectionSnapshot } from "./connectionsModel";
import type { DocumentSummary } from "./documents";
import { useConnections } from "./useConnections";

interface RouteProps {
  snapshot: ConnectionSnapshot;
  id: number;
  onOpen: (id: number) => void;
  onFocus?: (id: number) => void;
}

/** A directed route map, not a force-directed node graph. Every route is a real saved link. */
export function ConnectionRoutes({ snapshot, id, onOpen, onFocus }: RouteProps) {
  const page = snapshot.pages.find(item => item.id === id);
  if (!page) return <p className="muted">Choose a saved page.</p>;
  const routes = connectionRoutes(snapshot, id);
  const notebook = (item: DocumentSummary) => snapshot.notebooks.find(n => n.id === item.notebookId)?.name ?? "Loose pages";
  const list = (items: DocumentSummary[], empty: string) => items.length ? items.map(item =>
    <button className="route-card" type="button" key={item.id} onClick={() => (onFocus ?? onOpen)(item.id)}>
      <span><AtlasIcon name={item.notebookId === null ? "comet" : "moon"}/>{item.title}</span><small>{notebook(item)} · Page #{item.id}{item.id===id?" · Self-link":""}</small>
    </button>) : <p className="muted">{empty}</p>;
  return <div className="route-map" data-incoming={routes.incoming.length > 0} data-outgoing={routes.outgoing.length > 0}>
    <section className="route-lane" aria-label="Incoming backlinks">
      <h3>Backlinks <span>{routes.incoming.length}</span></h3>
      {list(routes.incoming, "No saved pages link here yet.")}
    </section>
    <section className="route-centre" aria-label="Selected page">
      <div className="route-orbit" aria-hidden="true"><div className="nexus-ring nexus-ring-back"/><span className="nexus-core"/><div className="nexus-ring nexus-ring-front"/></div>
      <span className="eyebrow">SELECTED PAGE · {notebook(page)}</span>
      <h2>{page.title}</h2>
      <span className="muted">{snapshot.facts.get(id)?.words ?? 0} words · Page #{id}</span>
      <button type="button" onClick={() => onOpen(id)}><AtlasIcon name="page"/>Open page →</button>
      {routes.unresolved > 0 && <p className="muted">{routes.unresolved} unresolved jump link(s)</p>}
    </section>
    <section className="route-lane" aria-label="Outgoing jump links">
      <h3>Jump links <span>{routes.outgoing.length}</span></h3>
      {list(routes.outgoing, "No saved jump links yet.")}
    </section>
  </div>;
}

export default function Connections({ headingRef, onOpen }: { headingRef?: Ref<HTMLHeadingElement>; onOpen: (id: number) => void }) {
  const { snapshot, loading, error, refresh } = useConnections(true);
  const [selected, setSelected] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [notebook, setNotebook] = useState("all");
  const id = snapshot?.pages.some(page => page.id === selected) ? selected : snapshot?.pages[0]?.id ?? null;
  const visible = snapshot?.pages.filter(page => (notebook === "all" || (notebook === "loose" ? page.notebookId === null : page.notebookId === Number(notebook))) &&
    page.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) ?? [];
  const total = snapshot ? [...snapshot.facts.values()].reduce((sum, facts) => sum + facts.targets.length, 0) : null;
  return <section className="connections-view">
    <div className="page-editor-heading"><h1 ref={headingRef} tabIndex={-1}>Connections</h1><button type="button" onClick={refresh} disabled={loading}><AtlasIcon name="refresh"/>Refresh</button></div>
    <p className="muted">Connection Nexus · Explore the real saved links between pages. Select a related page to make it the centre.</p>
    {loading && <p role="status">Mapping saved pages…</p>}
    {error && <p role="alert" className="editor-error">{error}</p>}
    {snapshot && <><div className="connections-controls">
      <label>World <select value={notebook} onChange={event => setNotebook(event.target.value)}>
        <option value="all">All notebooks</option><option value="loose">Loose pages</option>
        {snapshot.notebooks.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Find page <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Page title…" /></label>
      <span className="muted">{snapshot.pages.length} pages · {total} routes</span>
    </div>
    {snapshot.pages.length === 0 ? <p>No saved pages yet. Create a page and add a Jump link.</p> : <>
      <div className="connections-page-catalogue" aria-label="Choose the centre page">
        {visible.map(page => <button type="button" key={page.id} aria-pressed={id === page.id} onClick={() => setSelected(page.id)}><AtlasIcon name="page"/>{page.title}<small className="jump-identity">{snapshot.notebooks.find(n=>n.id===page.notebookId)?.name ?? (page.notebookId===null?"Loose pages":`Notebook #${page.notebookId}`)} · Page #{page.id}</small></button>)}
        {!visible.length && <p className="muted">No matching pages.</p>}
      </div>
      {id !== null && <ConnectionRoutes snapshot={snapshot} id={id} onFocus={setSelected} onOpen={onOpen}/>}
      <p className="muted connections-note">Routes are based on saved Markdown, including links across notebooks. Draft changes appear after saving and refreshing.</p>
    </>}</>}
  </section>;
}
