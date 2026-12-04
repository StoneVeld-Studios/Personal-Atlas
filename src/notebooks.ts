import type { DocumentSummary, Notebook } from "./documents";

export type NotebookFilter = "all" | "loose" | number;

/** Filtering is presentation only; it never deletes or moves stored pages. */
export function filterPages(items: readonly DocumentSummary[], filter: NotebookFilter): DocumentSummary[] {
  if (filter === "all") return [...items];
  const notebookId = filter === "loose" ? null : filter;
  return items.filter(item => item.notebookId === notebookId);
}


export interface NotebookCard {
  id: NotebookFilter;
  name: string;
  count: number;
}

/** Count from the page list, which also receives immediate local move updates. */
export function notebookCards(items: readonly DocumentSummary[], notebooks: readonly Notebook[]): NotebookCard[] {
  const counts = new Map<number | null, number>();
  for (const item of items) counts.set(item.notebookId, (counts.get(item.notebookId) ?? 0) + 1);
  return [
    { id: "all", name: "All pages", count: items.length },
    { id: "loose", name: "Loose pages", count: counts.get(null) ?? 0 },
    ...notebooks.map(notebook => ({ id: notebook.id, name: notebook.name, count: counts.get(notebook.id) ?? 0 })),
  ];
}
