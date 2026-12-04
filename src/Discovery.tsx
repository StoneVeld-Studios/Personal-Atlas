import { AtlasIcon } from "./AtlasIcon";
import { useEffect, useRef, useState } from "react";
import { matchExcerpt } from "./textSearch";
import { documents, errorMessage, type DocumentSummary, type Notebook } from "./documents";

interface Props {
  favourites: readonly number[];
  onOpen: (id: number) => void;
  onNew: () => void;
  onClose: () => void;
}

/** Read-only lookup; stale results cannot replace a newer search. */
export default function Discovery({ favourites, onOpen, onNew, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("all");
  const [onlyFavourites, setOnlyFavourites] = useState(false);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [results, setResults] = useState<DocumentSummary[]>([]);
  const [error, setError] = useState("");
  const [notebookError, setNotebookError] = useState("");
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [excerpts, setExcerpts] = useState<Map<number, NonNullable<ReturnType<typeof matchExcerpt>>>>(new Map());
  const [settledQuery, setSettledQuery] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    field.current?.focus();
  }, []);
  useEffect(() => {
    let active = true;
    void documents.notebooks().then(value => { if (active) { setNotebooks(value); setNotebookError(""); } })
      .catch(failure => { if (active) setNotebookError(errorMessage(failure)); });
    return () => { active = false; };
  }, [retry]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setSettledQuery(null);
    setActiveIndex(0);
    setError("");
    setResults([]);
    setExcerpts(new Map());
    const timer = window.setTimeout(() => {
      const operation = onlyFavourites && !query.trim()
        ? documents.list().then(pages => pages.filter(page => scope === "all" || (scope === "loose" ? page.notebookId === null : page.notebookId === Number(scope))))
        : documents.search(query, scope === "all" || scope === "loose" ? null : Number(scope), scope === "loose");
      void operation.then(value => { if (active) { setResults(value); setSettledQuery(query); } })
        .catch(failure => { if (active) setError(errorMessage(failure)); })
        .finally(() => { if (active) setLoading(false); });
    }, 180);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, scope, retry, onlyFavourites]);

  const visible = onlyFavourites ? results.filter(page => favourites.includes(page.id)) : results;
  useEffect(() => {
    if (loading || settledQuery !== query || !query.trim()) return;
    let valid = true;
    // Limit the optional excerpt work; title results remain usable even if an
    // individual saved body changed or cannot be read.
    const pages = (onlyFavourites ? results.filter(page => favourites.includes(page.id)) : results).slice(0, 12);
    async function read() {
      const next = new Map<number, NonNullable<ReturnType<typeof matchExcerpt>>>();
      for (let offset = 0; offset < pages.length && valid; offset += 4) {
        const batch = await Promise.allSettled(pages.slice(offset, offset + 4).map(page => documents.get(page.id)));
        if (!valid) return;
        for (const item of batch) {
          if (item.status !== "fulfilled") continue;
          const snippet = matchExcerpt(item.value.body, query);
          if (snippet) next.set(item.value.id, snippet);
        }
      }
      if (valid) setExcerpts(next);
    }
    void read();
    return () => { valid = false; };
  }, [results, settledQuery, query, loading, onlyFavourites, favourites]);
  return <section className="discovery-panel notebook-panel" aria-label="Find pages" onKeyDown={event => {
    if (event.key === "Escape") { event.stopPropagation(); onClose(); }
  }}>
    <div className="notebook-heading"><strong>Atlas Discovery</strong><button type="button" onClick={onClose}><AtlasIcon name="close"/>Close</button></div>
    <label className="visually-hidden" htmlFor="atlas-search">Search saved page titles and text</label>
    <input id="atlas-search" ref={field} value={query} maxLength={200} placeholder="Find a title or words inside a page…" onChange={event => { setSettledQuery(null); setQuery(event.target.value); }}
      onKeyDown={event => {
        if (loading || settledQuery !== query || !visible.length || event.nativeEvent.isComposing) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          setActiveIndex(index => (index + (event.key === "ArrowDown" ? 1 : -1) + visible.length) % visible.length);
        } else if (event.key === "Enter") {
          event.preventDefault();
          const page = visible[Math.min(activeIndex, visible.length - 1)];
          if (page) onOpen(page.id);
        }
      }} />
    <div className="discovery-controls">
      <label>Notebook <select value={scope} onChange={event => { setSettledQuery(null); setScope(event.target.value); }}>
        <option value="all">All pages</option><option value="loose">Loose pages</option>
        {notebooks.map(notebook => <option key={notebook.id} value={notebook.id}>{notebook.name}</option>)}
      </select></label>
      <button type="button" aria-pressed={onlyFavourites} onClick={() => { setSettledQuery(null); setOnlyFavourites(value => !value); }}><AtlasIcon name="star"/>Favourites</button>
      <button type="button" onClick={onNew}><AtlasIcon name="newPage"/>Quick capture</button>
    </div>
    {(error || notebookError) && <p role="alert" className="editor-error">{error || notebookError} <button type="button" onClick={() => setRetry(value => value + 1)}><AtlasIcon name="refresh"/>Retry</button></p>}
    <p className="muted" role="status">{loading ? "Searching…" : `${visible.length} ${visible.length === 1 ? "match" : "matches"}${results.length >= 100 && !(onlyFavourites && !query.trim()) ? " (first 100 results; narrow your search)" : ""}`}</p>
    <p className="muted">↑ ↓ select · Enter opens</p>
    <div className="notebook-page-list">
      {!loading && visible.map((page, index) => <button type="button" key={page.id} className={index === activeIndex ? "discovery-active" : undefined} ref={element => { if (element && index === activeIndex) element.scrollIntoView({ block: "nearest" }); }} onClick={() => onOpen(page.id)}>
        <AtlasIcon name={favourites.includes(page.id) ? "favourite" : page.notebookId === null ? "comet" : "page"}/>
        <span>{page.title}<small>{page.notebookId === null ? "Loose pages" : notebooks.find(notebook => notebook.id === page.notebookId)?.name ?? "Notebook"}</small>
        {excerpts.has(page.id) && <small className="search-excerpt">{excerpts.get(page.id)!.before}<mark>{excerpts.get(page.id)!.match}</mark>{excerpts.get(page.id)!.after}</small>}</span>
      </button>)}
    </div>
  </section>;
}
