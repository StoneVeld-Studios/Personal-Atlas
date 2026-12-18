import { AtlasIcon } from "./AtlasIcon";
import { useEffect, useMemo, useRef, useState } from "react";
import { DISCOVERY_PAGE_SIZE, discoveryPage, discoveryLocation, discoveryExcerpt, titleMatches, restoreDiscoveryPosition } from "./discoveryModel";
import { documents, errorMessage, type DocumentSummary, type Notebook, type Region } from "./documents";

interface Props {
  visible?: boolean;
  favourites: readonly number[];
  onOpen: (id: number) => void;
  onNew: () => void;
  onClose: () => void;
}
interface SearchResult { key:string; pages:DocumentSummary[]; error:string; }
type Excerpt=NonNullable<ReturnType<typeof discoveryExcerpt>>;
type ExcerptResult={kind:"match";snippet:Excerpt}|{kind:"none"}|{kind:"failed"};

/** Read-only lookup. Key results to the complete request before rendering or opening. */
export default function Discovery({ visible = true, favourites, onOpen, onNew, onClose }: Props) {
  const [query,setQuery]=useState("");
  const [scope,setScope]=useState("all");
  const [onlyFavourites,setOnlyFavourites]=useState(false);
  const [advanced,setAdvanced]=useState(false);
  const [notebooks,setNotebooks]=useState<Notebook[]>([]);
  const [regions,setRegions]=useState<Region[]>([]);
  const [metadataError,setMetadataError]=useState("");
  const [result,setResult]=useState<SearchResult|null>(null);
  const [requestedPage,setRequestedPage]=useState(0);
  const [activeIndex,setActiveIndex]=useState(0);
  const [excerptResult,setExcerptResult]=useState<{key:string;entries:Map<number,ExcerptResult>}|null>(null);
  const [retry,setRetry]=useState(0);
  const field=useRef<HTMLInputElement>(null);
  const selectedId=useRef<number|null>(null);
  const requestKey=JSON.stringify([query,scope,onlyFavourites,retry]);
  const current=result?.key===requestKey?result:null;
  const loading=current===null;
  const page=useMemo(()=>discoveryPage(current?.pages??[],favourites,onlyFavourites,requestedPage),[current,favourites,onlyFavourites,requestedPage]);
  const excerptKey=JSON.stringify([requestKey,page.items.map(item=>item.id)]);

  function resetPosition() {selectedId.current=null;setRequestedPage(0);setActiveIndex(0);setResult(null);setExcerptResult(null);}
  function goToPage(index:number,selection=0) {selectedId.current=null;setRequestedPage(index);setActiveIndex(selection);setExcerptResult(null);}
  function retrySearch(){resetPosition();setRetry(value=>value+1);}

  // Retain the selected result identity before a temporary close. Fresh
  // results may reorder, shrink or lose the previously selected page.
  function choosePage(id:number) {
    selectedId.current=id;
    onOpen(id);
  }

  useEffect(()=>{
    if(visible) field.current?.focus();
    else {setResult(null);setExcerptResult(null);}
  },[visible]);
  useEffect(()=>{
    if(!visible)return;
    let active=true;
    void Promise.allSettled([documents.notebooks(),documents.regions()]).then(([n,r])=>{
      if(!active)return;
      if(n.status==="fulfilled")setNotebooks(n.value);
      if(r.status==="fulfilled")setRegions(r.value);
      setMetadataError(n.status==="rejected"?errorMessage(n.reason):r.status==="rejected"?errorMessage(r.reason):"");
    });
    return()=>{active=false;};
  },[retry,visible]);
  useEffect(()=>{
    if(!visible)return;
    let active=true;
    const timer=window.setTimeout(()=>{
      const operation=onlyFavourites&&!query.trim()
        ? documents.list().then(pages=>pages.filter(item=>scope==="all"||(scope==="loose"?item.notebookId===null:item.notebookId===Number(scope))))
        : documents.search(query,scope==="all"||scope==="loose"?null:Number(scope),scope==="loose");
      void operation.then(pages=>{if(active)setResult({key:requestKey,pages,error:""});})
        .catch(failure=>{if(active)setResult({key:requestKey,pages:[],error:errorMessage(failure)});});
    },180);
    return()=>{active=false;window.clearTimeout(timer);};
  },[visible,requestKey,query,scope,onlyFavourites]);

  useEffect(()=>{
    if(!visible||!current||current.error)return;
    if(selectedId.current!==null) {
      const position=restoreDiscoveryPosition(current.pages,favourites,onlyFavourites,requestedPage,activeIndex,selectedId.current);
      selectedId.current=null;
      setRequestedPage(position.page);
      setActiveIndex(position.index);
    }
  },[visible,current,favourites,onlyFavourites,requestedPage,activeIndex]);

  useEffect(()=>{
    if(!visible||!current||current.error||!query.trim()||!page.items.length)return;
    let active=true;
    const entries=new Map<number,ExcerptResult>();
    async function read(){
      for(let offset=0;offset<page.items.length&&active;offset+=4){
        const batch=page.items.slice(offset,offset+4);
        const bodies=await Promise.allSettled(batch.map(item=>documents.get(item.id)));
        if(!active)return;
        bodies.forEach((body,i)=>{
          const id=batch[i]!.id;
          if(body.status==="rejected"||body.value.id!==id){entries.set(id,{kind:"failed"});return;}
          const snippet=discoveryExcerpt(body.value.body,query);
          entries.set(id,snippet?{kind:"match",snippet}:{kind:"none"});
        });
        setExcerptResult({key:excerptKey,entries:new Map(entries)});
      }
    }
    void read();
    return()=>{active=false;};
  },[visible,current,query,page.items,excerptKey]);
  const excerpts=excerptResult?.key===excerptKey?excerptResult.entries:new Map<number,ExcerptResult>();
  const limited=(current?.pages.length??0)>=100&&!(onlyFavourites&&!query.trim());
  return <section hidden={!visible} className="discovery-panel notebook-panel" aria-label="Find pages" onKeyDown={event=>{
    if(event.key==="Escape"){event.stopPropagation();onClose();}
  }}>
    <div className="notebook-heading"><strong>INKVELD Discovery</strong><button type="button" onClick={onClose}><AtlasIcon name="close"/>Close</button></div>
    <label className="visually-hidden" htmlFor="atlas-search">Search saved page titles and text</label>
    <input id="atlas-search" ref={field} value={query} maxLength={200} placeholder="Find a title or words inside a page…" onChange={event=>{resetPosition();setQuery(event.target.value);}}
      onKeyDown={event=>{
        if(loading||!page.items.length||event.nativeEvent.isComposing)return;
        const index=Math.min(activeIndex,page.items.length-1);
        if(event.key==="ArrowDown"||event.key==="ArrowUp"){
          event.preventDefault();
          if(event.key==="ArrowDown"&&index===page.items.length-1&&page.page+1<page.count)goToPage(page.page+1);
          else if(event.key==="ArrowUp"&&index===0&&page.page>0)goToPage(page.page-1,DISCOVERY_PAGE_SIZE-1);
          else setActiveIndex((index+(event.key==="ArrowDown"?1:-1)+page.items.length)%page.items.length);
        }else if(event.key==="Enter"){event.preventDefault();const item=page.items[index];if(item)choosePage(item.id);}
      }}/>
    <div className="discovery-controls">
      <button type="button" aria-expanded={advanced} onClick={()=>setAdvanced(value=>!value)}><AtlasIcon name="settings"/>Filters{scope!=="all"||onlyFavourites?" · active":""}</button>
      <button type="button" onClick={()=>{selectedId.current=page.items[Math.min(activeIndex,page.items.length-1)]?.id??null;onNew();}}><AtlasIcon name="newPage"/>Quick capture</button>
      {advanced&&<>
        <label>Notebook <select value={scope} onChange={event=>{resetPosition();setScope(event.target.value);}}>
          <option value="all">All pages</option><option value="loose">Loose pages</option>
          {notebooks.map(notebook=><option key={notebook.id} value={notebook.id}>{notebook.name}</option>)}
        </select></label>
        <button type="button" aria-pressed={onlyFavourites} onClick={()=>{resetPosition();setOnlyFavourites(value=>!value);}}><AtlasIcon name="star"/>Favourites</button>
        <button type="button" disabled={scope==="all"&&!onlyFavourites} onClick={()=>{resetPosition();setScope("all");setOnlyFavourites(false);}}><AtlasIcon name="refresh"/>Clear filters</button>
      </>}
    </div>
    {(current?.error||metadataError)&&<p role="alert" className="editor-error">{current?.error||metadataError} <button type="button" onClick={retrySearch}><AtlasIcon name="refresh"/>Retry</button></p>}
    <p className="muted" role="status">{loading?"Searching…":current?.error?"Search unavailable":`${page.total} ${page.total===1?"match":"matches"}${limited?" (within first 100 results; narrow your search)":""}`}</p>
    <p className="muted">Saved pages only · ↑ ↓ select · Enter opens</p>
    <div className="notebook-page-list">
      {!loading&&page.items.map((item,index)=>{
        const excerpt=excerpts.get(item.id);
        const titleHit=titleMatches(item.title,query);
        const selected=index===Math.min(activeIndex,page.items.length-1);
        return <button type="button" key={item.id} className={selected?"discovery-active":undefined}
          ref={element=>{if(visible&&element&&selected)element.scrollIntoView({block:"nearest"});}} onClick={()=>choosePage(item.id)}>
          <AtlasIcon name={favourites.includes(item.id)?"favourite":item.notebookId===null?"comet":"page"}/>
          <span>{item.title}<small>{discoveryLocation(item,notebooks,regions)}</small>
          {query.trim()&&<small className="discovery-match-kind">{titleHit?"Title match":""}{titleHit&&excerpt?.kind==="match"?" · ":""}{excerpt?.kind==="match"?`Content match · line ${excerpt.snippet.line}`:excerpt?.kind==="failed"?" · excerpt unavailable":excerpt?.kind==="none"&&!titleHit?"Match no longer found in latest content":!excerpt?" · reading excerpt…":""}</small>}
          {excerpt?.kind==="match"&&<small className="search-excerpt">{excerpt.snippet.before}<mark>{excerpt.snippet.match}</mark>{excerpt.snippet.after}</small>}</span>
        </button>;
      })}
    </div>
    {!loading&&page.count>1&&<div className="universe-pagination">
      <button type="button" disabled={page.page===0} onClick={()=>goToPage(page.page-1)}><AtlasIcon name="left"/>Previous</button>
      <span>Results {page.page*DISCOVERY_PAGE_SIZE+1}–{page.page*DISCOVERY_PAGE_SIZE+page.items.length} of {page.total}</span>
      <button type="button" disabled={page.page+1>=page.count} onClick={()=>goToPage(page.page+1)}><AtlasIcon name="right"/>Next</button>
    </div>}
  </section>;
}
