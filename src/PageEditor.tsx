import { useEffect, useRef, useState } from "react";
import { documents, errorMessage, type AtlasDocument, type DocumentSummary } from "./documents";

/** Explicit saves only. Unsaved drafts stay mounted when navigating Atlas. */
export default function PageEditor() {
  const [items, setItems] = useState<DocumentSummary[]>([]);
  const [saved, setSaved] = useState<AtlasDocument | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);
  const locked = useRef(false);
  const dirty = title !== (saved?.title ?? "") || body !== (saved?.body ?? "");

  // Prevent losing a draft on page reload where the webview supports this event.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function perform(action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  async function refresh() {
    setItems(await documents.list());
    setReady(true);
  }

  useEffect(() => {
    void perform(refresh);
    // The editor mounts only on the first visit to Page.
  }, []);

  function load(document: AtlasDocument | null) {
    setSaved(document);
    setTitle(document?.title ?? "");
    setBody(document?.body ?? "");
  }

  function open(id: number) {
    if (dirty) return;
    void perform(async () => {
      load(await documents.get(id));
      setNotice("Document opened.");
    });
  }

  function save() {
    if (!dirty || !title.trim()) return;
    void perform(async () => {
      const result = await documents.save({
        id: saved?.id ?? null, expectedRevision: saved?.revision ?? null, title, body,
      });
      // Update the baseline only after the native transaction confirms success.
      load(result);
      setNotice("Saved locally.");
      // Retain the successful result even if refreshing the list fails.
      setItems(previous => [
        { id: result.id, title: result.title, updatedAt: result.updatedAt },
        ...previous.filter(item => item.id !== result.id),
      ]);
      try {
        await refresh();
      } catch {
        setNotice("Saved locally. Refresh the list to see other changes.");
      }
    });
  }

  return <section className="page-editor" aria-label="Local document editor">
    <div className="page-editor-heading">
      <div>
        <p className="eyebrow">LOCAL WORKSPACE / MARKDOWN</p>
        <h1>Page</h1>
      </div>
      <span className={dirty ? "draft-indicator" : "saved-indicator"}>
        {dirty ? "Unsaved changes" : saved ? "Saved locally" : "New document"}
      </span>
    </div>
    <div className="document-workspace">
      <aside className="document-list" aria-label="Saved documents">
        <div className="document-list-actions">
          <button type="button" disabled={dirty || busy || !ready}
            onClick={() => { load(null); setNotice(""); setError(""); }}>New page</button>
          <button type="button" disabled={busy} onClick={() => void perform(refresh)}>Refresh</button>
        </div>
        {ready && items.length === 0 && <p className="muted">No pages saved yet.</p>}
        {items.map(item => <button type="button" key={item.id}
          aria-current={saved?.id === item.id ? "page" : undefined}
          disabled={dirty || busy} onClick={() => open(item.id)}>{item.title}</button>)}
      </aside>
      <div className="document-content">
        <label htmlFor="document-title">Title</label>
        <input id="document-title" value={title} maxLength={200}
          disabled={busy || !ready} onChange={event => setTitle(event.target.value)}
          placeholder="Give your page a title" />
        <label htmlFor="document-body">Markdown source</label>
        <textarea id="document-body" value={body} disabled={busy || !ready}
          onChange={event => setBody(event.target.value)} spellCheck={false}
          placeholder={"# Start writing\n\nYour page stays on this device."} />
        <div className="editor-actions">
          <button type="button" className="primary-action"
            disabled={busy || !ready || !dirty || !title.trim()} onClick={save}>Save page</button>
          <button type="button" disabled={busy || !dirty}
            onClick={() => { load(saved); setError(""); setNotice("Unsaved edits discarded."); }}>
            Discard unsaved edits
          </button>
        </div>
        {dirty && <p className="muted">Save before opening another page or closing Atlas. Unsaved text is not recovered after exit.</p>}
        {busy && <p role="status" className="muted">Working with local storage…</p>}
        {notice && <p role="status" className="saved-indicator">{notice}</p>}
        {error && <p role="alert" className="editor-error">{error}</p>}
      </div>
    </div>
  </section>;
}
