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

/** Titles are presentation, IDs are identity. Compare canonical local names
 * without preventing distinct documents in different notebooks. */
export function duplicateTitles(pages: readonly DocumentSummary[], title:string, notebookId:number|null, currentId:number|null) {
  const key=title.trim().normalize("NFC").toLowerCase();
  if(!key)return [];
  return pages.filter(page=>page.id!==currentId&&page.notebookId===notebookId&&page.title.trim().normalize("NFC").toLowerCase()===key);
}
export function duplicateTitleKey(title:string, notebookId:number|null, currentId:number|null, conflicts:readonly DocumentSummary[]):string {
  return JSON.stringify([title.trim(),notebookId,currentId,conflicts.map(page=>page.id).sort((a,b)=>a-b)]);
}
export function jumpCandidates(pages:readonly DocumentSummary[], query:string, currentId:number|null) {
  const needle=query.trim().toLowerCase();
  return pages.filter(page=>page.id!==currentId&&page.title.toLowerCase().includes(needle));
}
