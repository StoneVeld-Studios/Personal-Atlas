import type { DocumentSummary, Notebook, Region } from "./documents";
import { matchExcerpt } from "./textSearch.ts";

export const DISCOVERY_PAGE_SIZE = 12;

/** Match native SQLite's default ASCII case folding. Literal punctuation stays literal. */
export function titleMatches(title:string, query:string):boolean {
  const fold=(value:string)=>value.replace(/[A-Z]/g,char=>char.toLowerCase());
  return !!query.trim() && fold(title).includes(fold(query.trim()));
}

export function discoveryPage(results:readonly DocumentSummary[], favourites:readonly number[],
  onlyFavourites:boolean, requested:number) {
  const visible=onlyFavourites?results.filter(page=>favourites.includes(page.id)):[...results];
  const count=Math.max(1,Math.ceil(visible.length/DISCOVERY_PAGE_SIZE));
  const page=Math.max(0,Math.min(count-1,Number.isFinite(requested)?Math.trunc(requested):0));
  return {total:visible.length,count,page,items:visible.slice(page*DISCOVERY_PAGE_SIZE,(page+1)*DISCOVERY_PAGE_SIZE)};
}

export function discoveryLocation(page:DocumentSummary, notebooks:readonly Notebook[], regions:readonly Region[]):string {
  if(page.notebookId===null)return `Loose pages · Page #${page.id}`;
  const notebook=notebooks.find(item=>item.id===page.notebookId);
  const region=regions.find(item=>item.id===notebook?.regionId);
  return [region?.name,notebook?.name??`Notebook #${page.notebookId}`,`Page #${page.id}`].filter(Boolean).join(" · ");
}

/** Line number is a source line, not a visual wrapped row. */
export function discoveryExcerpt(body:string,query:string) {
  const excerpt=matchExcerpt(body,query);
  if(!excerpt)return null;
  const needle=query.trim().replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  const found=new RegExp(needle,"iu").exec(body);
  if(!found)return null;
  return {...excerpt,line:body.slice(0,found.index).split(/\r\n|\r|\n/).length};
}
