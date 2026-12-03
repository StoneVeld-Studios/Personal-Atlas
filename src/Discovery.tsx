import { useEffect, useRef, useState } from "react";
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
    setError("");
    setResults([]);
    const timer = window.setTimeout(() => {
      const operation = onlyFavourites && !query.trim()
        ? documents.list().then(pages => pages.filter(page => scope === "all" || (scope === "loose" ? page.notebookId === null : page.notebookId === Number(scope))))
        : documents.search(query, scope === "all" || scope === "loose" ? null : Number(scope), scope === "loose");
      void operation.then(value => { if (active) setResults(value); })
        .catch(failure => { if (active) setError(errorMessage(failure)); })
        .finally(() => { if (active) setLoading(false); });
    }, 180);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, scope, retry, onlyFavourites]);

  const visible = onlyFavourites ? results.filter(page => favourites.includes(page.id)) : results;
  return <section className="discovery-panel notebook-panel" aria-label="Find pages" onKeyDown={event => {
    if (event.key === "Escape") { event.stopPropagation(); onClose(); }
  }}>
    <div className="notebook-heading"><strong>Atlas Discovery</strong><button type="button" onClick={onClose}>Close</button></div>
    <label className="visually-hidden" htmlFor="atlas-search">Search saved page titles and text</label>
    <input id="atlas-search" ref={field} value={query} maxLength={200} placeholder="Find a title or words inside a page…" onChange={event => setQuery(event.target.value)} />
    <div className="discovery-controls">
      <label>Notebook <select value={scope} onChange={event => setScope(event.target.value)}>
        <option value="all">All pages</option><option value="loose">Loose pages</option>
        {notebooks.map(notebook => <option key={notebook.id} value={notebook.id}>{notebook.name}</option>)}
      </select></label>
      <button type="button" aria-pressed={onlyFavourites} onClick={() => setOnlyFavourites(value => !value)}>★ Favourites</button>
      <button type="button" onClick={onNew}>＋ Quick capture</button>
    </div>
    {(error || notebookError) && <p role="alert" className="editor-error">{error || notebookError} <button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button></p>}
    <p className="muted" role="status">{loading ? "Searching…" : `${visible.length} matches${results.length >= 100 && !(onlyFavourites && !query.trim()) ? " (first 100 results; narrow your search)" : ""}`}</p>
    <div className="notebook-page-list">
      {!loading && visible.map(page => <button type="button" key={page.id} onClick={() => onOpen(page.id)}>
        <span aria-hidden="true" className="notebook-page-mark">{favourites.includes(page.id) ? "★" : "▤"}</span>
        <span>{page.title}<small>{page.notebookId === null ? "Loose pages" : notebooks.find(notebook => notebook.id === page.notebookId)?.name ?? "Notebook"}</small></span>
      </button>)}
    </div>
  </section>;
}
