import {useEffect,useState,type Ref} from "react";
import {AtlasIcon} from "./AtlasIcon";
import {documents,errorMessage,type DocumentSummary} from "./documents";
import {workshopTools,filterWorkshop,inspectSavedPage} from "./workshopModel";

export default function Workshop({headingRef}:{headingRef?:Ref<HTMLHeadingElement>}) {
  const [query,setQuery]=useState("");
  const [category,setCategory]=useState("All");
  const [selected,setSelected]=useState("statistics");
  const [pages,setPages]=useState<DocumentSummary[]>([]);
  const [pageId,setPageId]=useState("");
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const [retry,setRetry]=useState(0);
  const [inspection,setInspection]=useState<{id:number;data:ReturnType<typeof inspectSavedPage>}|null>(null);
  const [reading,setReading]=useState(false);
  const [inspectionError,setInspectionError]=useState("");
  const tool=workshopTools.find(item=>item.id===selected)!;
  const matches=filterWorkshop(query,category);
  useEffect(()=>{
    let active=true;
    setLoading(true);setError("");
    void documents.list().then(items=>{
      if(!active)return;
      setPages(items);setPageId(previous=>items.some(page=>String(page.id)===previous)?previous:"");
    }).catch(failure=>{if(active)setError(errorMessage(failure));})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[retry]);
  useEffect(()=>{
    setInspection(null);setInspectionError("");setReading(false);
    if(tool.status!=="available"||!pageId||loading||error)return;
    let active=true;
    const id=Number(pageId);
    setReading(true);
    void documents.get(id).then(page=>{
      if(!active)return;
      if(page.id!==id)throw Error("The selected page changed. Refresh and try again.");
      setInspection({id,data:inspectSavedPage(page.body,pages)});
    }).catch(failure=>{if(active)setInspectionError(errorMessage(failure));})
      .finally(()=>{if(active)setReading(false);});
    return()=>{active=false;};
  },[pageId,selected,pages,loading,error,retry]);
  const data=inspection?.id===Number(pageId)?inspection.data:null;
  return <section className="workshop-view" aria-label="Workshop catalogue">
    <div className="page-editor-heading"><h1 ref={headingRef} tabIndex={-1}>Workshop</h1><button type="button" disabled={loading} onClick={()=>{setInspection(null);setRetry(value=>value+1);}}><AtlasIcon name="refresh"/>Refresh saved pages</button></div>
    <p className="muted">Explore tools for your workspace. Available inspections read saved documents only. Worker execution is not enabled.</p>
    <div className="connections-controls">
      <label>Find tool <input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search tools…"/></label>
      <label>Category <select value={category} onChange={event=>setCategory(event.target.value)}>
        {["All",...new Set(workshopTools.map(item=>item.category))].map(value=><option key={value}>{value}</option>)}
      </select></label>
    </div>
    <div className="workshop-layout">
      <div className="workshop-catalogue" aria-label="Choose a tool">
        {matches.map(item=><button type="button" key={item.id} aria-pressed={selected===item.id} onClick={()=>{if(selected!==item.id){setInspection(null);setSelected(item.id);}}}>
          <AtlasIcon name={item.status==="locked"?"shield":item.status==="available"?"check":"tools"}/><span>{item.name}<small>{item.category} · {item.status}</small></span>
        </button>)}
        {!matches.length&&<p className="muted">No matching tools.</p>}
      </div>
      <div className="workshop-inspector">
        <span className="eyebrow">{tool.status.toUpperCase()}</span><h2>{tool.name}</h2>
        <p>{tool.purpose}</p>
        <dl><dt>Input</dt><dd>{tool.input}</dd><dt>Effect</dt><dd>{tool.effect}</dd><dt>Permissions</dt><dd>{tool.status==="available"?"Existing local saved-page reads only":"Not enabled in this build"}</dd></dl>
        {tool.status==="available"?<>
          {error&&<p role="alert" className="editor-error">{error}</p>}
          <label>Saved page <select value={pageId} disabled={loading||!!error} onChange={event=>{setInspection(null);setPageId(event.target.value);}}>
            <option value="">Choose a page</option>{pages.map(page=><option key={page.id} value={page.id}>{page.title} · Page #{page.id}</option>)}
          </select></label>
          {loading||reading?<p role="status">Reading saved data…</p>:null}
          {inspectionError&&<p role="alert" className="editor-error">{inspectionError}</p>}
          {data&&selected==="statistics"&&<dl><dt>Words</dt><dd>{data.facts.words}</dd><dt>Source lines</dt><dd>{data.lines}</dd><dt>Headings</dt><dd>{data.headings.length}</dd></dl>}
          {data&&selected==="headings"&&<div><p>{data.headings.length} headings</p><ol className="workshop-findings">{data.headings.slice(0,100).map(heading=><li key={heading.start}>H{heading.depth} · {heading.title}</li>)}</ol>{data.headings.length>100&&<p>First 100 headings shown.</p>}</div>}
          {data&&selected==="references"&&<div><p>{data.facts.targets.length} distinct resolved pages · {data.facts.unresolved} unresolved local links</p><ul className="workshop-findings">{data.facts.targets.slice(0,100).map(id=><li key={id}>{pages.find(page=>page.id===id)?.title??"Page"} · #{id}</li>)}</ul>{data.facts.targets.length>100&&<p>First 100 destinations shown.</p>}</div>}
        </>:<p className="muted">Catalogue preview only. No execution or document changes are available for this tool.</p>}
      </div>
    </div>
  </section>;
}
