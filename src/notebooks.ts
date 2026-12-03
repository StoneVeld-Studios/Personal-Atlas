import type { DocumentSummary } from "./documents";

export type NotebookFilter = "all" | "loose" | number;

/** Filtering is presentation only; it never deletes or moves stored pages. */
export function filterPages(items: readonly DocumentSummary[], filter: NotebookFilter): DocumentSummary[] {
  if (filter === "all") return [...items];
  const notebookId = filter === "loose" ? null : filter;
  return items.filter(item => item.notebookId === notebookId);
}
