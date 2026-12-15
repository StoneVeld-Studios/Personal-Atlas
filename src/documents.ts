/** Narrow native document API. Browser previews cannot write to local storage. */
export interface DocumentSummary {
  id: number;
  notebookId: number | null;
  title: string;
  updatedAt: string;
}
export interface AtlasDocument extends DocumentSummary {
  body: string;
  revision: number;
}
export interface Notebook { id: number; name: string; pageCount: number; regionId: number | null; }
export interface Region { id: number; name: string; notebookCount: number; }
export interface RevisionSummary { revision: number; title: string; updatedAt: string; }
export interface SaveRequest {
  id: number | null;
  expectedRevision: number | null;
  title: string;
  body: string;
}
export interface DraftState { generation: number; draft: SaveRequest | null; }
type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;

function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const native = (window as Window & { __TAURI__?: { core?: { invoke: Invoke } } }).__TAURI__;
  if (!native?.core) {
    return Promise.reject(new Error("Open Atlas in its native desktop window to access local documents."));
  }
  return native.core.invoke<T>(command, args);
}

/** Read requests may time out safely: they never mutate the database. */
export function readWithDeadline<T>(operation: Promise<T>, timeoutMs = 8000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(
      "Local storage did not respond in time. Your saved pages are unchanged. Try Refresh or reopen Atlas."
    )), timeoutMs);
    operation.then(
      result => { window.clearTimeout(timer); resolve(result); },
      error => { window.clearTimeout(timer); reject(error); },
    );
  });
}

export const documents = {
  list: () => readWithDeadline(invoke<DocumentSummary[]>("list_documents")),
  search: (query: string, notebookId: number | null = null, looseOnly = false) =>
    readWithDeadline(invoke<DocumentSummary[]>("search_documents", { query, notebookId, looseOnly })),
  get: (id: number) => readWithDeadline(invoke<AtlasDocument>("get_document", { id })),
  save: (request: SaveRequest, draftGeneration: number) =>
    invoke<AtlasDocument>("save_document", { request, draftGeneration }),
  history: (id: number) => readWithDeadline(invoke<RevisionSummary[]>("list_revisions", { id })),
  revision: (id: number, revision: number) => readWithDeadline(invoke<AtlasDocument>("get_revision", { id, revision })),
  backup: () => invoke<string>("create_backup"),
  exportMarkdown: (id: number, revision: number) => invoke<string>("export_markdown", { id, revision }),
  notebooks: () => readWithDeadline(invoke<Notebook[]>("list_notebooks")),
  regions: () => readWithDeadline(invoke<Region[]>("list_regions")),
  renameRegion: (id: number, expectedName: string, name: string) => invoke<Region>("rename_region", {id, expectedName, name}),
  createRegion: (name: string) => invoke<Region>("create_region", { name }),
  moveNotebook: (id: number, expectedRegionId: number | null, regionId: number | null) =>
    invoke<void>("move_notebook", { id, expectedRegionId, regionId }),
  createNotebook: (name: string) => invoke<Notebook>("create_notebook", { name }),
  moveDocument: (id: number, expectedNotebookId: number | null, notebookId: number | null) =>
    invoke<void>("move_document", { id, expectedNotebookId, notebookId }),
  finishClose: (generation: number) => invoke<void>("finish_close", { generation }),
  recovery: () => readWithDeadline(invoke<DraftState>("get_recovery")),
  replaceRecovery: (generation: number, draft: SaveRequest | null) =>
    invoke<number>("replace_recovery", { generation, draft }),
};

export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "Local document operation failed.";
}
