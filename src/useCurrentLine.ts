import { useEffect, type RefObject } from "react";
import { currentLineBand, cursorPosition } from "./editorMargin";

/** Paint only the background of the native textarea. No duplicate text layer,
 * selection changes, content changes or interception of native input. */
export function useCurrentLine(field: RefObject<HTMLTextAreaElement | null>,
  enabled: boolean, layoutKey: string, body: string): void {
  useEffect(() => {
    const editor=field.current;
    if (!enabled || !editor || editor.wrap !== "off") return;
    const update=()=>{
      const css=getComputedStyle(editor);
      const offset=editor.selectionDirection==="backward"?editor.selectionStart:editor.selectionEnd;
      const band=currentLineBand(cursorPosition(editor.value,offset).line,
        parseFloat(css.lineHeight),parseFloat(css.paddingTop)||0,editor.scrollTop,editor.clientHeight);
      editor.style.setProperty("--current-line-top",`${band.top}px`);
      editor.style.setProperty("--current-line-height",`${band.height}px`);
    };
    const events=["scroll","select","keyup","pointerup","input","focus"] as const;
    for(const event of events) editor.addEventListener(event,update,{passive:true});
    const resize=typeof ResizeObserver==="function"?new ResizeObserver(update):null;
    resize?.observe(editor);
    window.addEventListener("resize",update);
    update();
    return ()=>{
      for(const event of events) editor.removeEventListener(event,update);
      resize?.disconnect();
      window.removeEventListener("resize",update);
      editor.style.removeProperty("--current-line-top");
      editor.style.removeProperty("--current-line-height");
    };
  },[field,enabled,layoutKey,body]);
}
