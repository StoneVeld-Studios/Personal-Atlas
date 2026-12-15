import { useEffect, useRef } from "react";
import { AtlasIcon } from "./AtlasIcon";
import { contextCommandIds, editorCommands, type EditorCommandId } from "./editorCommands";
import { documentFonts, highlightColours, fontSizes, type DocumentFont, type HighlightColour, type FontSize } from "./fontSize";
import type { MoveDirection } from "./selectionMovement";

interface Props {
  selectedText: string;
  onCommand: (id: EditorCommandId) => void;
  onMove: (direction: MoveDirection) => void;
  onFamily: (value: DocumentFont | "default") => void;
  onSize: (value: FontSize | "default") => void;
  onHighlight: (value: HighlightColour | "default") => void;
  onFind: () => void;
  onClose: (restoreFocus: boolean) => void;
}

/** An app-owned companion to the native context menu. Native spelling,
 * clipboard commands and platform accessibility remain untouched. */
export default function SelectionTools(props: Props) {
  const panel = useRef<HTMLElement>(null);
  const selected = props.selectedText.trim().length > 0;
  useEffect(() => {
    panel.current?.focus({preventScroll:true});
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !panel.current?.contains(event.target)) props.onClose(false);
    }
    document.addEventListener("pointerdown",outside);
    return () => document.removeEventListener("pointerdown",outside);
  }, []);
  return <section ref={panel} className="selection-tools" role="dialog" aria-label="Selection tools" tabIndex={-1}
    onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); props.onClose(true); } }}>
    <div className="notebook-heading"><strong>{selected ? "Selected text" : "Line & paragraph tools"}</strong>
      <button type="button" aria-label="Close selection tools" onClick={() => props.onClose(true)}><AtlasIcon name="close"/></button>
    </div>
    {selected && <p className="selection-tools-excerpt">{props.selectedText.slice(0,100)}{props.selectedText.length>100?"…":""}</p>}
    <div className="selection-tools-actions">
      {contextCommandIds(selected).map(id => {
        const command = editorCommands[id];
        return <button type="button" key={id} title={command.label} onClick={() => props.onCommand(id)}><AtlasIcon name={command.icon}/>{command.label}</button>;
      })}
    </div>
    {selected && <>
      <div className="selection-tools-appearance">
        <label>Font <select aria-label="Selection font" value="" onChange={event => props.onFamily(event.target.value as DocumentFont | "default")}>
          <option value="" disabled>Choose font</option><option value="default">Default font</option>{Object.keys(documentFonts).map(value => <option key={value}>{value}</option>)}
        </select></label>
        <label>Size <select aria-label="Selection font size" value="" onChange={event => props.onSize(event.target.value==="default"?"default":Number(event.target.value) as FontSize)}>
          <option value="" disabled>Choose size</option><option value="default">Default size</option>{fontSizes.map(value => <option key={value} value={value}>{value} pt</option>)}
        </select></label>
        <label>Highlight <select aria-label="Selection highlight colour" value="" onChange={event => props.onHighlight(event.target.value as HighlightColour | "default")}>
          <option value="" disabled>Choose colour</option><option value="default">Remove highlight</option>{Object.keys(highlightColours).map(value => <option key={value}>{value}</option>)}
        </select></label>
      </div>
      <div className="selection-tools-actions" role="group" aria-label="Move selected text">
        {(["left","right","up","down"] as const).map(direction => <button type="button" key={direction} onClick={() => props.onMove(direction)}><AtlasIcon name={direction}/>Move {direction}</button>)}
      </div>
      {!/[\r\n]/.test(props.selectedText) && props.selectedText.length<=1000 && <button type="button" onClick={props.onFind}><AtlasIcon name="search"/>Find selected text</button>}
    </>}
    <small className="muted">Ordinary right-click retains system spelling and clipboard commands.</small>
  </section>;
}
