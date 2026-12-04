import { AtlasIcon } from "./AtlasIcon";
import { useRef, type Ref } from "react";
import type { RevisionSummary } from "./documents";

export type ToolSection = "history" | "backup" | "files";

interface PageToolsProps {
  panelRef: Ref<HTMLElement>;
  simple: boolean;
  section: ToolSection;
  busy: boolean;
  dirty: boolean;
  ready: boolean;
  savedRevision: number | null;
  history: RevisionSummary[] | null;
  onSection: (section: ToolSection) => void;
  onClose: () => void;
  onHistory: () => void;
  onRevision: (revision: number) => void;
  onBackup: () => void;
  onImport: (file: File) => void;
  onExport: () => void;
}

/** Presentation only: the editor retains ownership of all storage operations. */
export default function PageTools(props: PageToolsProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const blocked = !props.ready || props.busy || props.dirty;
  const pageBlocked = blocked || props.savedRevision === null;
  const historyLabel = props.simple ? "Past versions" : "Revision history";
  const categories: { id: ToolSection; label: string }[] = [
    { id: "history", label: historyLabel },
    { id: "backup", label: "Backup" },
    { id: "files", label: "Files" },
  ];

  return <section ref={props.panelRef} className="notebook-panel page-tools-panel" id="page-tools" aria-label="Page tools">
    <div className="notebook-heading">
      <strong>Tools</strong>
      <button type="button" aria-label="Close tools" onClick={props.onClose}><AtlasIcon name="close"/>Close</button>
    </div>
    <div className="notebook-browser">
      <div className="notebook-filters" role="group" aria-label="Tool categories">
        {categories.map(category => <button key={category.id} type="button"
          aria-pressed={props.section === category.id}
          onClick={() => props.onSection(category.id)}>
          <span className="notebook-card-name"><AtlasIcon name={category.id === "files" ? "folder" : category.id}/>{category.label}</span>
        </button>)}
      </div>
      <div className="notebook-inspect">
        <div className="notebook-inspect-heading">
          <strong>{categories.find(category => category.id === props.section)?.label}</strong>
        </div>
        {props.section === "history" && <>
          {props.savedRevision === null ? <p className="muted">Save a page to see its versions.</p>
            : props.history === null ? <button className="tool-action" type="button" disabled={pageBlocked} onClick={props.onHistory}><AtlasIcon name="history"/>View {props.simple ? "past versions" : "revision history"}</button>
            : <div className="revision-list" aria-label="Saved revisions">
              {props.history.length === 0 && <p className="muted">No saved versions yet.</p>}
              {props.history.map(item => <button key={item.revision} type="button"
                aria-current={item.revision === props.savedRevision ? "true" : undefined}
                disabled={pageBlocked || item.revision === props.savedRevision}
                onClick={() => props.onRevision(item.revision)}>
                <span><AtlasIcon name="history"/>{props.simple ? "Version" : "Revision"} {item.revision}{item.revision === props.savedRevision ? " · Current" : ""}</span>
                <span className="muted">{new Date(item.updatedAt).toLocaleString()}</span>
                <span className="revision-title">{item.title}</span>
              </button>)}
              {props.history.some(item => item.revision !== props.savedRevision) && <p className="muted">Older versions open as drafts. Save to keep one.</p>}
            </div>}
        </>}
        {props.section === "backup" && <>
          <button className="tool-action" type="button" disabled={blocked} onClick={props.onBackup}><AtlasIcon name="backup"/>Create backup</button>
          <p className="muted">Make a local copy of your workspace.</p>
        </>}
        {props.section === "files" && <div className="tool-file-actions">
          <button type="button" disabled={blocked} onClick={() => fileInput.current?.click()}><AtlasIcon name="import"/>{props.simple ? "Open text file (.md)" : "Import Markdown"}</button>
          <button type="button" disabled={pageBlocked} onClick={props.onExport}><AtlasIcon name="export"/>{props.simple ? "Save text file (.md)" : "Export Markdown"}</button>
        </div>}
        {props.dirty && <p className="muted">Save or undo changes to use these tools.</p>}
        {props.busy && <p role="status" className="muted">Working…</p>}
      </div>
    </div>
    <input ref={fileInput} type="file" accept=".md,.markdown" hidden onChange={event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (file) props.onImport(file);
    }} />
  </section>;
}
