/** Narrow native document API. Browser previews cannot write to local storage. */
export interface DocumentSummary {
  id: number;
  title: string;
  updatedAt: string;
}
export interface AtlasDocument extends DocumentSummary {
  body: string;
  revision: number;
}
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

export const documents = {
  list: () => invoke<DocumentSummary[]>("list_documents"),
  get: (id: number) => invoke<AtlasDocument>("get_document", { id }),
  save: (request: SaveRequest, draftGeneration: number) =>
    invoke<AtlasDocument>("save_document", { request, draftGeneration }),
  recovery: () => invoke<DraftState>("get_recovery"),
  replaceRecovery: (generation: number, draft: SaveRequest | null) =>
    invoke<number>("replace_recovery", { generation, draft }),
};

export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "Local document operation failed.";
}
