import type { DocumentSummary } from "./documents";

/** Atlas-generated links reference an immutable local page ID, not a filesystem path. */
export function pageLink(page: DocumentSummary, selected = ""): string {
  const label = (selected.trim() || page.title).replace(/[\r\n]+/g, " ").replace(/[\\\[\]]/g, "\\$&");
  return `[${label}](atlas:page/${page.id})`;
}

/** Only local IDs and simple Markdown filenames are supported; never open a path or URL. */
export function resolvePageLink(href: string, pages: readonly DocumentSummary[]): DocumentSummary | undefined {
  const stable = /^atlas:page\/([1-9][0-9]*)$/.exec(href);
  if (stable) return pages.find(page => Number.isSafeInteger(Number(stable[1])) && page.id === Number(stable[1]));
  let name: string;
  try { name = decodeURIComponent(href.replace(/^\.\//, "")); } catch { return undefined; }
  if (!/^[^/\\:#?\x00-\x1f]+\.md$/i.test(name) || name.startsWith(".")) return undefined;
  const title = name.slice(0, -3).toLocaleLowerCase();
  const matching = pages.filter(page => page.title.toLocaleLowerCase() === title);
  return matching.length === 1 ? matching[0] : undefined;
}
