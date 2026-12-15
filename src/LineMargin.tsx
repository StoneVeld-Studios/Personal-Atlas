import { useEffect, useMemo, useState, type RefObject } from "react";
import { revisionLineStates, sourceLines } from "./editorMargin";

/** No-wrap logical line gutter. Render only visible rows, and measure the
 * native textarea instead of assuming a particular font or zoom level. */
export default function EditorMargin({ field, body, comparison, numbers, layoutKey }: {
  field: RefObject<HTMLTextAreaElement | null>; body: string; comparison: ReturnType<typeof revisionLineStates> | null;
  numbers: boolean; layoutKey: string;
}) {
  const count = useMemo(() => sourceLines(body).length, [body]);
  const [geometry,setGeometry] = useState({height:0, line:0, top:0, scroll:0});
  useEffect(() => {
    const editor = field.current;
    if (!editor) return;
    const update = () => {
      const css = getComputedStyle(editor);
      const line = parseFloat(css.lineHeight);
      const top = editor.clientTop + (parseFloat(css.paddingTop) || 0);
      setGeometry({height:editor.clientHeight, line:Number.isFinite(line) && line>0 ? line : 0, top, scroll:editor.scrollTop});
    };
    update();
    editor.addEventListener("scroll",update,{passive:true});
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
    observer?.observe(editor);
    window.addEventListener("resize",update);
    return () => { editor.removeEventListener("scroll",update); observer?.disconnect(); window.removeEventListener("resize",update); };
  },[field,layoutKey,body]);
  const {height,line,top,scroll}=geometry;
  const first=line ? Math.max(0,Math.floor((scroll-top)/line)) : 0;
  const last=line ? Math.min(count,Math.ceil((scroll+height-top)/line)+1) : 0;
  return <div className="editor-margin" aria-label="Logical line margin"
    style={{width:numbers ? `${Math.max(2,String(count).length)+2}ch` : ".65rem"}}>
    {Array.from({length:Math.max(0,last-first)},(_,i)=>{
      const index=first+i;
      const state=comparison?.states?.[index];
      return <div key={index} className="editor-margin-line" style={{top:top+index*line-scroll,height:line}}
        data-change={state ?? "unchanged"} title={state==="saved"?"Changed in last save":state==="unsaved"?"Differs from saved page":undefined}>
        {numbers && index+1}
      </div>;
    })}
  </div>;
}
