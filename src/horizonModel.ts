import type { DocumentSummary, Notebook, Region } from "./documents";
import { notebookCards, type NotebookFilter } from "./notebooks";

export type PageIntent = (
  { kind: "new" } | { kind: "page"; id: number } | { kind: "rename"; id: number } |
  { kind: "organize"; id: number } | { kind: "notebook"; filter: NotebookFilter }
) & { origin?: "discovery" };

export interface HorizonSnapshot {
  pages: DocumentSummary[];
  notebooks: Notebook[];
  regions: Region[];
}

/** Pure metadata projection; the native list is already newest-first. */
export function horizonView(snapshot: HorizonSnapshot) {
  const cards = notebookCards(snapshot.pages, snapshot.notebooks);
  const notebookNames = new Map(snapshot.notebooks.map(notebook => [notebook.id, notebook.name]));
  return {
    pageCount: snapshot.pages.length,
    notebookCount: snapshot.notebooks.length,
    looseCount: cards.find(card => card.id === "loose")?.count ?? 0,
    worlds: cards.filter(card => typeof card.id === "number"),
    recent: snapshot.pages.slice(0, 6).map(page => ({
      ...page,
      notebookName: page.notebookId === null ? "Loose pages" : notebookNames.get(page.notebookId) ?? "Notebook",
    })),
  };
}

/** Page navigation must never replace a current unsaved draft. */
export function decidePageIntent(intent: PageIntent, dirty: boolean): "open" | "inspect" | "protect" {
  if (intent.kind === "notebook") return "inspect";
  return dirty ? "protect" : "open";
}
